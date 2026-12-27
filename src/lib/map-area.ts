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
): T[] {
  const activeBounds = isValidBounds(bounds) ? bounds : null
  const activeRadius = isValidRadius(radius) ? radius : null
  if (!activeBounds && !activeRadius) return properties
  return properties.filter(
    (property) =>
      (!activeBounds || isWithinBounds(property, activeBounds)) &&
      (!activeRadius || isWithinRadius(property, activeRadius)),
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
