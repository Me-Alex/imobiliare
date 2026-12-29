/**
 * Pure map-area logic for catalog area search (Phase 3 slice 1).
 *
 * A listing can be placed on the map only when it has real coordinates.
 * Listings without coordinates stay in the list, are absent from the map,
 * and are excluded while a bounds/radius area filter is active (their
 * position inside the area cannot be verified).
 */
export interface MapBounds {
  south: number
  west: number
  north: number
  east: number
}

export interface MapRadius {
  lat: number
  lng: number
  km: number
}

export interface Coordinated {
  lat: number | null | undefined
  lng: number | null | undefined
}

export function hasCoordinates<T extends Coordinated>(
  property: T,
): property is T & { lat: number; lng: number } {
  return (
    typeof property.lat === 'number' &&
    typeof property.lng === 'number' &&
    Number.isFinite(property.lat) &&
    Number.isFinite(property.lng) &&
    property.lat >= -90 &&
    property.lat <= 90 &&
    property.lng >= -180 &&
    property.lng <= 180 &&
    !(property.lat === 0 && property.lng === 0)
  )
}

export function isValidBounds(bounds: MapBounds | null | undefined): bounds is MapBounds {
  if (!bounds) return false
  const { south, west, north, east } = bounds
  return (
    [south, west, north, east].every(Number.isFinite) &&
    south >= -90 &&
    north <= 90 &&
    west >= -180 &&
    east <= 180 &&
    south < north &&
    west < east
  )
}

export function isValidRadius(radius: MapRadius | null | undefined): radius is MapRadius {
  if (!radius) return false
  return (
    Number.isFinite(radius.lat) &&
    Number.isFinite(radius.lng) &&
    Number.isFinite(radius.km) &&
    radius.lat >= -90 &&
    radius.lat <= 90 &&
    radius.lng >= -180 &&
    radius.lng <= 180 &&
    radius.km > 0 &&
    radius.km <= 50
  )
}

export function isWithinBounds(property: Coordinated, bounds: MapBounds): boolean {
  if (!hasCoordinates(property)) return false
  return (
    property.lat >= bounds.south &&
    property.lat <= bounds.north &&
    property.lng >= bounds.west &&
    property.lng <= bounds.east
  )
}

const EARTH_RADIUS_KM = 6371

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function isWithinRadius(property: Coordinated, radius: MapRadius): boolean {
  if (!hasCoordinates(property)) return false
  return haversineKm(property, radius) <= radius.km
}

/**
 * Applies the active area filter (bounds and/or radius; both must match
 * when both are set). Without an area filter the input is returned as-is,
 * including listings without coordinates.
 */
export function filterByMapArea<T extends Coordinated>(
  properties: T[],
  bounds: MapBounds | null,
  radius: MapRadius | null,
  polygon?: MapPolygon | null,
): T[] {
  const activeBounds = isValidBounds(bounds) ? bounds : null
  const activeRadius = isValidRadius(radius) ? radius : null
  const activePolygon = isValidPolygon(polygon) ? normalizePolygon(polygon) : null
  if (!activeBounds && !activeRadius && !activePolygon) return properties
  return properties.filter(
    (property) =>
      (!activeBounds || isWithinBounds(property, activeBounds)) &&
      (!activeRadius || isWithinRadius(property, activeRadius)) &&
      (!activePolygon || isWithinPolygon(property, activePolygon)),
  )
}

export function countWithoutCoordinates(properties: Coordinated[]): number {
  return properties.filter((property) => !hasCoordinates(property)).length
}

/** Rounds to ~1 m precision so URLs stay short and stable. */
export function roundCoordinate(value: number): number {
  return Math.round(value * 100_000) / 100_000
}

export function normalizeBounds(bounds: MapBounds): MapBounds {
  return {
    south: roundCoordinate(bounds.south),
    west: roundCoordinate(bounds.west),
    north: roundCoordinate(bounds.north),
    east: roundCoordinate(bounds.east),
  }
}

export function normalizeRadius(radius: MapRadius): MapRadius {
  return {
    lat: roundCoordinate(radius.lat),
    lng: roundCoordinate(radius.lng),
    km: Math.round(radius.km * 10) / 10,
  }
}

export function boundsEqual(a: MapBounds | null, b: MapBounds | null): boolean {
  if (!a || !b) return a === b
  const na = normalizeBounds(a)
  const nb = normalizeBounds(b)
  return na.south === nb.south && na.west === nb.west && na.north === nb.north && na.east === nb.east
}

/** Drawn polygon area search (Phase 6 slice 4). Vertices in click order. */
export interface MapPolygonPoint {
  lat: number
  lng: number
}
export type MapPolygon = MapPolygonPoint[]

export const MAX_POLYGON_VERTICES = 24

function samePoint(a: MapPolygonPoint, b: MapPolygonPoint): boolean {
  return a.lat === b.lat && a.lng === b.lng
}

/** Strips a closing repeat + consecutive duplicates, rounds coordinates. */
export function normalizePolygon(points: MapPolygon): MapPolygon {
  const out: MapPolygon = []
  for (const point of points) {
    const rounded = { lat: roundCoordinate(point.lat), lng: roundCoordinate(point.lng) }
    const last = out[out.length - 1]
    if (!last || !samePoint(last, rounded)) out.push(rounded)
  }
  const first = out[0]
  const last = out[out.length - 1]
  if (out.length > 1 && first && last && samePoint(first, last)) out.pop()
  return out
}

function orientation(a: MapPolygonPoint, b: MapPolygonPoint, c: MapPolygonPoint): number {
  const value = (b.lat - a.lat) * (c.lng - b.lng) - (b.lng - a.lng) * (c.lat - b.lat)
  if (Math.abs(value) < 1e-12) return 0
  return value > 0 ? 1 : 2
}

function onSegment(a: MapPolygonPoint, b: MapPolygonPoint, c: MapPolygonPoint): boolean {
  // b collinear with a-c: inside the bounding box?
  return (
    b.lat <= Math.max(a.lat, c.lat) && b.lat >= Math.min(a.lat, c.lat) &&
    b.lng <= Math.max(a.lng, c.lng) && b.lng >= Math.min(a.lng, c.lng)
  )
}

function segmentsIntersect(
  p1: MapPolygonPoint, q1: MapPolygonPoint,
  p2: MapPolygonPoint, q2: MapPolygonPoint,
): boolean {
  const o1 = orientation(p1, q1, p2)
  const o2 = orientation(p1, q1, q2)
  const o3 = orientation(p2, q2, p1)
  const o4 = orientation(p2, q2, q1)
  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(p1, p2, q1)) return true
  if (o2 === 0 && onSegment(p1, q2, q1)) return true
  if (o3 === 0 && onSegment(p2, p1, q2)) return true
  if (o4 === 0 && onSegment(p2, q1, q2)) return true
  return false
}

/** True when no two non-adjacent edges touch/cross (bow-tie etc.). */
export function isSimplePolygon(points: MapPolygon): boolean {
  const polygon = normalizePolygon(points)
  const n = polygon.length
  if (n < 3) return false
  for (let i = 0; i < n; i++) {
    const a1 = polygon[i]!
    const a2 = polygon[(i + 1) % n]!
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1) continue // adjacent
      if (i === 0 && j === n - 1) continue // adjacent via closing edge
      const b1 = polygon[j]!
      const b2 = polygon[(j + 1) % n]!
      if (segmentsIntersect(a1, a2, b1, b2)) return false
    }
  }
  return true
}

export function polygonAreaDegrees(points: MapPolygon): number {
  const polygon = normalizePolygon(points)
  let sum = 0
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!
    const b = polygon[(i + 1) % polygon.length]!
    sum += a.lng * b.lat - b.lng * a.lat
  }
  return Math.abs(sum / 2)
}

export function isValidPolygon(points: MapPolygon | null | undefined): points is MapPolygon {
  if (!points || !Array.isArray(points)) return false
  const polygon = normalizePolygon(points)
  if (polygon.length < 3 || polygon.length > MAX_POLYGON_VERTICES) return false
  const coordsOk = polygon.every(
    (p) =>
      Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
      p.lat >= -90 && p.lat <= 90 && p.lng >= -180 && p.lng <= 180 &&
      !(p.lat === 0 && p.lng === 0),
  )
  if (!coordsOk) return false
  // Degenerate (collinear / zero-area) and self-intersecting shapes are
  // rejected, never silently reinterpreted.
  if (polygonAreaDegrees(polygon) <= 1e-10) return false
  return isSimplePolygon(polygon)
}

/** Ray casting; points on an edge/vertex count as inside. */
export function isWithinPolygon(property: Coordinated, points: MapPolygon): boolean {
  if (!hasCoordinates(property)) return false
  const polygon = normalizePolygon(points)
  const { lat, lng } = property
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!
    const b = polygon[(i + 1) % polygon.length]!
    if (orientation(a, { lat, lng }, b) === 0 && onSegment(a, { lat, lng }, b)) return true
  }
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i]!.lng
    const yi = polygon[i]!.lat
    const xj = polygon[j]!.lng
    const yj = polygon[j]!.lat
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersects) inside = !inside
  }
  return inside
}

/** `poligon=lat,lng;lat,lng;...` — malformed input yields null, honestly ignored. */
export function parsePolygonParam(value: string | null | undefined): MapPolygon | null {
  if (!value) return null
  const parts = value.split(';').filter((part) => part.trim().length > 0)
  if (parts.length < 3 || parts.length > MAX_POLYGON_VERTICES + 1) return null
  const points: MapPolygon = []
  for (const part of parts) {
    const coords = part.split(',')
    if (coords.length !== 2) return null
    const lat = Number(coords[0]?.trim())
    const lng = Number(coords[1]?.trim())
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    points.push({ lat, lng })
  }
  const polygon = normalizePolygon(points)
  return isValidPolygon(polygon) ? polygon : null
}

export function serializePolygonParam(points: MapPolygon): string {
  return normalizePolygon(points)
    .map((p) => `${p.lat},${p.lng}`)
    .join(';')
}

export function polygonEqual(a: MapPolygon | null, b: MapPolygon | null): boolean {
  if (!a || !b) return a === b
  return serializePolygonParam(a) === serializePolygonParam(b)
}
