/**
 * Commute-to-point (Phase 7 slice 1): driving time from listings to a
 * user-chosen destination, via OSRM's table service.
 *
 * Honesty constraints, verified live 2026-12-29 against
 * router.project-osrm.org: the public demo answers `foot`/`bike` profile
 * names with byte-identical driving durations/distances (aliases to the
 * car profile), so only driving is offered and labelled. No transit,
 * walking or cycling times are shown. Durations are free-flow estimates
 * from OSM road data + speed profiles — no live or historical traffic.
 *
 * The demo server is restricted to reasonable, non-commercial use at
 * <=1 request/second with no guarantees; production needs a self-hosted
 * OSRM (OSRM_API_URL) or a commercial provider. See docs/commute.md.
 */

export interface CommutePoint { lat: number; lng: number }
export interface CommuteOrigin extends CommutePoint { id: string }
export interface CommuteResult {
  id: string
  /** Driving duration in minutes, one decimal; null = no route found. */
  minutes: number | null
  distanceKm: number | null
}

export const COMMUTE_MAX_ORIGINS = 60
export const COMMUTE_MIN_MINUTES = 5
export const COMMUTE_MAX_MINUTES = 180

export function isValidCommutePoint(p: CommutePoint | null | undefined): p is CommutePoint {
  return !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng)
    && p.lat >= -90 && p.lat <= 90 && p.lng >= -180 && p.lng <= 180
    && !(p.lat === 0 && p.lng === 0)
}

export function normalizeCommutePoint(p: CommutePoint): CommutePoint {
  return { lat: Math.round(p.lat * 1e5) / 1e5, lng: Math.round(p.lng * 1e5) / 1e5 }
}

export function parseDestinationParam(value: string | null): CommutePoint | null {
  if (!value) return null
  const parts = value.split(',').map((s) => Number(s.trim()))
  if (parts.length !== 2) return null
  const [lat, lng] = parts
  if (lat === undefined || lng === undefined) return null
  const point = { lat, lng }
  return isValidCommutePoint(point) ? normalizeCommutePoint(point) : null
}

export function serializeDestinationParam(p: CommutePoint): string {
  const n = normalizeCommutePoint(p)
  return `${n.lat},${n.lng}`
}

export function parseMaxMinutesParam(value: string | null): number | null {
  if (!value) return null
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  const rounded = Math.round(n)
  return rounded >= COMMUTE_MIN_MINUTES && rounded <= COMMUTE_MAX_MINUTES ? rounded : null
}

/** OSRM table URL: origins are sources, destination is the single target. */
export function buildOsrmTableUrl(baseUrl: string, origins: CommuteOrigin[], destination: CommutePoint): string {
  const coords = [...origins, destination]
    .map((p) => `${p.lng},${p.lat}`)
    .join(';')
  const sources = origins.map((_, i) => i).join(';')
  const url = new URL(`/table/v1/driving/${coords}`, baseUrl)
  url.searchParams.set('sources', sources)
  url.searchParams.set('destinations', String(origins.length))
  url.searchParams.set('annotations', 'duration,distance')
  return url.toString()
}

interface OsrmTableResponse {
  code?: string
  durations?: (number | null)[][]
  distances?: (number | null)[][]
}

/** Map an OSRM table response back to origins; null cells stay null. */
export function parseOsrmTable(data: unknown, origins: CommuteOrigin[]): CommuteResult[] | null {
  const table = data as OsrmTableResponse
  if (!table || table.code !== 'Ok' || !Array.isArray(table.durations)) return null
  return origins.map((origin, i) => {
    const seconds = table.durations?.[i]?.[0]
    const metres = table.distances?.[i]?.[0]
    return {
      id: origin.id,
      minutes: typeof seconds === 'number' && Number.isFinite(seconds)
        ? Math.round((seconds / 60) * 10) / 10 : null,
      distanceKm: typeof metres === 'number' && Number.isFinite(metres)
        ? Math.round((metres / 1000) * 10) / 10 : null,
    }
  })
}

/**
 * Apply max-minutes filter + optional commute sort. Listings without a
 * result (no coords, demo, beyond cap, no route) are excluded only when a
 * max is set; sorting puts unknown times last, never inventing a value.
 */
export function applyCommute<T extends { id: string }>(
  items: T[],
  results: Map<string, CommuteResult>,
  maxMinutes: number | null,
  sortByCommute: boolean,
): T[] {
  let out = items
  if (maxMinutes !== null) {
    out = out.filter((item) => {
      const r = results.get(item.id)
      return r !== undefined && r.minutes !== null && r.minutes <= maxMinutes
    })
  }
  if (sortByCommute) {
    out = [...out].sort((a, b) => {
      const ma = results.get(a.id)?.minutes ?? null
      const mb = results.get(b.id)?.minutes ?? null
      if (ma === null && mb === null) return 0
      if (ma === null) return 1
      if (mb === null) return -1
      return ma - mb
    })
  }
  return out
}

export function formatCommute(r: CommuteResult): string | null {
  if (r.minutes === null) return null
  const mins = r.minutes < 1 ? '<1 min' : `${Math.round(r.minutes)} min`
  return r.distanceKm !== null ? `${mins} · ${r.distanceKm} km` : mins
}
