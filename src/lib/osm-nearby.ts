import { haversineKm } from '@/lib/map-area'
import { median, normalizeZoneName } from '@/lib/zone-evidence'

/**
 * Zone / listing surroundings from OpenStreetMap (Phase 5 slice 7).
 *
 * Source: Overpass API, queried server-side only (see osm-server.ts).
 * Everything here is pure and fixture-tested: query building, response
 * parsing, classification, dedupe and distance ordering.
 *
 * Honesty rules:
 * - Only named points are shown. An unnamed stop/school/park in OSM is
 *   not presented as a place a person can look for.
 * - Distances are straight-line (haversine) from a stated reference
 *   point — never walking times; we have no routing source.
 * - Absence in OSM is not absence in reality: OSM coverage is
 *   contributor-made and can be incomplete. The UI says so.
 * - The zone reference point is the median position of the zone's real
 *   listings with coordinates ("centrul anunțurilor"), never an
 *   invented zone centre. Below MIN_CENTROID_LISTINGS there is no
 *   reference point and no OSM section.
 */

export interface GeoPoint {
  lat: number
  lng: number
}

/** Below this many coordinated real listings, no zone reference point. */
export const MIN_CENTROID_LISTINGS = 3
/** Radius around the zone reference point. */
export const ZONE_OSM_RADIUS_M = 1500
/** Radius around a single listing's published position. */
export const LISTING_OSM_RADIUS_M = 1000
/** Named points listed per category (the count still shows all). */
export const OSM_TOP_PER_CATEGORY = 5

export type OsmCategoryKey = 'metro' | 'tram' | 'bus' | 'school' | 'kindergarten' | 'park'

export const OSM_CATEGORIES: { key: OsmCategoryKey; label: string }[] = [
  { key: 'metro', label: 'Metrou' },
  { key: 'tram', label: 'Tramvai' },
  { key: 'bus', label: 'Autobuz' },
  { key: 'school', label: 'Școli' },
  { key: 'kindergarten', label: 'Grădinițe' },
  { key: 'park', label: 'Parcuri' },
]

/** English category labels (Phase 10 slice 2); place names stay as mapped. */
export const OSM_CATEGORY_LABELS_EN: Record<OsmCategoryKey, string> = {
  metro: 'Metro',
  tram: 'Tram',
  bus: 'Bus',
  school: 'Schools',
  kindergarten: 'Kindergartens',
  park: 'Parks',
}

export function osmCategoryLabel(key: OsmCategoryKey, locale: 'ro' | 'en'): string {
  if (locale === 'en') return OSM_CATEGORY_LABELS_EN[key]
  return OSM_CATEGORIES.find((category) => category.key === key)?.label ?? key
}

export interface OsmPlace {
  name: string
  /** Straight-line distance from the reference point, metres. */
  distanceM: number
  /** Line refs as mapped in OSM (ref / route_ref), Phase 110; absent = not mapped. */
  lines?: string
}

export interface OsmCategoryResult {
  key: OsmCategoryKey
  label: string
  /** Named, deduped points in radius. */
  count: number
  /** Nearest named points, ascending distance, capped. */
  nearest: OsmPlace[]
}

export interface OsmNearbyResult {
  categories: OsmCategoryResult[]
  radiusM: number
}

/**
 * Median position of coordinated listings — robust to one misplaced
 * pin, unlike a mean. Returns null below the minimum sample.
 */
export function listingsCentroid(points: GeoPoint[]): { center: GeoPoint; sample: number } | null {
  const valid = points.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180,
  )
  if (valid.length < MIN_CENTROID_LISTINGS) return null
  const lat = median(valid.map((p) => p.lat))
  const lng = median(valid.map((p) => p.lng))
  if (lat === null || lng === null) return null
  return { center: { lat, lng }, sample: valid.length }
}

/**
 * One Overpass query for all categories. `out center` gives ways and
 * relations (schools, parks) a representative point. Metro entrances
 * (railway=subway_entrance) are deliberately not queried: they would
 * duplicate the station under the same name.
 */
export function buildOverpassQuery(center: GeoPoint, radiusM: number): string {
  const around = `(around:${Math.round(radiusM)},${center.lat.toFixed(6)},${center.lng.toFixed(6)})`
  const selectors = [
    `nwr["station"="subway"]${around}`,
    `nwr["railway"="station"]["subway"="yes"]${around}`,
    // Phase 110: modern public_transport tagging (station / stop_position /
    // platform with a mode flag) — Bucharest stops increasingly use it and
    // the legacy-only query missed them. Same-name dedupe keeps one entry.
    `nwr["public_transport"="station"]["subway"="yes"]${around}`,
    `nwr["public_transport"="stop_position"]["subway"="yes"]${around}`,
    `nwr["railway"="tram_stop"]${around}`,
    `nwr["public_transport"~"^(platform|stop_position)$"]["tram"="yes"]${around}`,
    `nwr["highway"="bus_stop"]${around}`,
    `nwr["public_transport"~"^(platform|stop_position)$"]["bus"="yes"]${around}`,
    `nwr["public_transport"~"^(platform|stop_position)$"]["trolleybus"="yes"]${around}`,
    `nwr["amenity"="school"]${around}`,
    `nwr["amenity"="kindergarten"]${around}`,
    `nwr["leisure"="park"]${around}`,
  ]
  return `[out:json][timeout:25];(${selectors.join(';')};);out center tags;`
}

function classify(tags: Record<string, string>): OsmCategoryKey | null {
  const pt = tags.public_transport
  if (
    tags.station === 'subway'
    || (tags.railway === 'station' && tags.subway === 'yes')
    || ((pt === 'station' || pt === 'stop_position') && tags.subway === 'yes')
  ) return 'metro'
  if (tags.railway === 'tram_stop' || ((pt === 'platform' || pt === 'stop_position') && tags.tram === 'yes')) return 'tram'
  if (
    tags.highway === 'bus_stop'
    || ((pt === 'platform' || pt === 'stop_position') && (tags.bus === 'yes' || tags.trolleybus === 'yes'))
  ) return 'bus'
  if (tags.amenity === 'school') return 'school'
  if (tags.amenity === 'kindergarten') return 'kindergarten'
  if (tags.leisure === 'park') return 'park'
  return null
}

interface OverpassElement {
  type?: unknown
  lat?: unknown
  lon?: unknown
  center?: { lat?: unknown; lon?: unknown }
  tags?: Record<string, unknown>
}

function elementPoint(element: OverpassElement): GeoPoint | null {
  const lat = typeof element.lat === 'number' ? element.lat : element.center?.lat
  const lng = typeof element.lon === 'number' ? element.lon : element.center?.lon
  if (typeof lat !== 'number' || typeof lng !== 'number') return null
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return { lat, lng }
}

/**
 * Parse an Overpass JSON response. Malformed input yields empty
 * categories (the caller distinguishes fetch failure from empty data;
 * a 200 with garbage must not crash the page). Points beyond the
 * radius are dropped even if Overpass returned them (way centres can
 * sit outside). Duplicates — same category, same normalised name,
 * e.g. bus stops on both sides of the street — keep only the nearest.
 */
export function parseOverpassResponse(
  payload: unknown,
  center: GeoPoint,
  radiusM: number,
): OsmNearbyResult {
  const byCategory = new Map<OsmCategoryKey, Map<string, OsmPlace>>()
  for (const { key } of OSM_CATEGORIES) byCategory.set(key, new Map())

  const elements =
    payload !== null && typeof payload === 'object' && Array.isArray((payload as { elements?: unknown }).elements)
      ? ((payload as { elements: unknown[] }).elements as OverpassElement[])
      : []

  for (const element of elements) {
    if (element === null || typeof element !== 'object') continue
    const rawTags = element.tags
    if (rawTags === null || typeof rawTags !== 'object') continue
    const tags: Record<string, string> = {}
    for (const [k, v] of Object.entries(rawTags)) {
      if (typeof v === 'string') tags[k] = v
    }
    const name = (tags.name ?? '').trim()
    if (!name) continue
    const category = classify(tags)
    if (!category) continue
    const point = elementPoint(element)
    if (!point) continue
    const distanceM = haversineKm(center, point) * 1000
    if (distanceM > radiusM) continue

    const bucket = byCategory.get(category)
    if (!bucket) continue
    const dedupeKey = normalizeZoneName(name)
    const lines = (tags.route_ref ?? tags.ref ?? '').trim().slice(0, 60) || undefined
    const existing = bucket.get(dedupeKey)
    if (!existing || distanceM < existing.distanceM) {
      bucket.set(dedupeKey, {
        name, distanceM: Math.round(distanceM),
        ...(lines ?? existing?.lines ? { lines: lines ?? existing?.lines } : {}),
      })
    } else if (lines && !existing.lines) {
      bucket.set(dedupeKey, { ...existing, lines })
    }
  }

  return {
    radiusM,
    categories: OSM_CATEGORIES.map(({ key, label }) => {
      const places = [...(byCategory.get(key)?.values() ?? [])].sort(
        (a, b) => a.distanceM - b.distanceM || a.name.localeCompare(b.name, 'ro-RO'),
      )
      return {
        key,
        label,
        count: places.length,
        nearest: places.slice(0, OSM_TOP_PER_CATEGORY),
      }
    }),
  }
}

/** "350 m" / "1,2 km" — rounded, no false precision. */
export function formatDistanceM(distanceM: number): string {
  if (distanceM < 1000) return `${Math.round(distanceM / 10) * 10} m`
  return `${(distanceM / 1000).toLocaleString('ro-RO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`
}

/** Transit modes in display order (Phase 110). */
export const OSM_TRANSIT_KEYS: readonly OsmCategoryKey[] = ['metro', 'tram', 'bus']

export interface NearestTransit {
  key: OsmCategoryKey
  label: string
  /** Nearest named stop/station, or null when none mapped in radius. */
  place: OsmPlace | null
  count: number
}

/**
 * Nearest named metro/tram/bus stop per mode. Distances stay
 * straight-line metres — no walking/transit times are derived, ever.
 * A null place means "none mapped in radius", not "none exists".
 */
export function nearestTransit(result: OsmNearbyResult): NearestTransit[] {
  return OSM_TRANSIT_KEYS.map((key) => {
    const category = result.categories.find((c) => c.key === key)
    return {
      key,
      label: category?.label ?? key,
      place: category?.nearest[0] ?? null,
      count: category?.count ?? 0,
    }
  })
}
