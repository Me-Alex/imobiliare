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
/** Cap for the combined (sum of both legs) filter; two legs at the single cap. */
export const COMMUTE_MAX_SUM_MINUTES = 360

/**
 * Phase 58: optional second destination. Filter modes: `each` = every set
 * destination within its own cap (timp-max / timp-max-2); `sum` = the two
 * driving times added together within one total cap (timp-max). A "worst
 * leg <= X" filter is not offered separately because it is exactly
 * equivalent to `each` with the same cap on both legs; the worst leg is
 * instead a sort mode (`max`), where it does differ.
 */
export type CommuteFilterMode = 'each' | 'sum'
export type CommuteSortMode = 'first' | 'second' | 'sum' | 'max'

export function parseCommuteFilterModeParam(value: string | null): CommuteFilterMode {
  return value === 'suma' || value === 'sum' ? 'sum' : 'each'
}

const COMMUTE_SORT_MODES: Record<string, CommuteSortMode> = {
  commuteAsc: 'first',
  commute2Asc: 'second',
  commuteSumAsc: 'sum',
  commuteMaxAsc: 'max',
}

/** Catalog sort value -> commute sort mode; null for non-commute sorts. */
export function commuteSortModeForSort(sort: string | null | undefined): CommuteSortMode | null {
  if (!sort) return null
  return COMMUTE_SORT_MODES[sort] ?? null
}

export function isCommuteSort(sort: string | null | undefined): boolean {
  return commuteSortModeForSort(sort) !== null
}

export const COMMUTE_SORT_LABELS: Record<CommuteSortMode, string> = {
  first: 'destinația 1',
  second: 'destinația 2',
  sum: 'suma celor două drumuri',
  max: 'cel mai lung dintre cele două drumuri',
}

export function commuteSortDescription(mode: CommuteSortMode): string {
  return `Sortare după timpul de drum cu mașina: ${COMMUTE_SORT_LABELS[mode]}, de la cel mai scurt la cel mai lung; anunțurile fără timp calculat pentru criteriul ales apar la final.`
}

/** Plain-language disclosure of the active combined filter, or null. */
export function commuteFilterDescription(
  hasSecondDestination: boolean,
  filterMode: CommuteFilterMode,
  maxMinutes: number | null,
  maxMinutes2: number | null,
): string | null {
  if (hasSecondDestination && filterMode === 'sum') {
    return maxMinutes === null
      ? null
      : `Filtru activ: suma timpilor de drum spre cele două destinații este cel mult ${maxMinutes} min. Anunțurile fără timp calculat pentru oricare destinație sunt excluse.`
  }
  const parts: string[] = []
  if (maxMinutes !== null) parts.push(hasSecondDestination ? `destinația 1 în cel mult ${maxMinutes} min` : `cel mult ${maxMinutes} min`)
  if (hasSecondDestination && maxMinutes2 !== null) parts.push(`destinația 2 în cel mult ${maxMinutes2} min`)
  if (parts.length === 0) return null
  return `Filtru activ: ${parts.join(' și ')}. Anunțurile fără timp calculat pentru o destinație cu limită sunt excluse.`
}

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

export function parseMaxMinutesParam(
  value: string | null,
  maxAllowed: number = COMMUTE_MAX_MINUTES,
): number | null {
  if (!value) return null
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  const rounded = Math.round(n)
  return rounded >= COMMUTE_MIN_MINUTES && rounded <= maxAllowed ? rounded : null
}

/**
 * OSRM table URL: origins are sources, the destination(s) are the target
 * column(s). Phase 58: a second destination rides in the SAME table call
 * (destinations=n;n+1), so two destinations cost one upstream request —
 * the cap, cache and <=1 req/s fair-use budget are unchanged.
 */
export function buildOsrmTableUrl(
  baseUrl: string,
  origins: CommuteOrigin[],
  destination: CommutePoint,
  destination2?: CommutePoint | null,
): string {
  const destinations = destination2 ? [destination, destination2] : [destination]
  const coords = [...origins, ...destinations]
    .map((p) => `${p.lng},${p.lat}`)
    .join(';')
  const sources = origins.map((_, i) => i).join(';')
  const url = new URL(`/table/v1/driving/${coords}`, baseUrl)
  url.searchParams.set('sources', sources)
  url.searchParams.set(
    'destinations',
    destinations.map((_, i) => origins.length + i).join(';'),
  )
  url.searchParams.set('annotations', 'duration,distance')
  return url.toString()
}

interface OsrmTableResponse {
  code?: string
  durations?: (number | null)[][]
  distances?: (number | null)[][]
}

/**
 * Map one destination column of an OSRM table response back to origins;
 * null cells stay null (no route to that destination). Column 0 is the
 * first destination, column 1 the optional second.
 */
export function parseOsrmTable(
  data: unknown,
  origins: CommuteOrigin[],
  column = 0,
): CommuteResult[] | null {
  const table = data as OsrmTableResponse
  if (!table || table.code !== 'Ok' || !Array.isArray(table.durations)) return null
  return origins.map((origin, i) => {
    const seconds = table.durations?.[i]?.[column]
    const metres = table.distances?.[i]?.[column]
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
 * Combined driving minutes for a sort/filter criterion. `sum`/`max` need
 * BOTH legs: if either destination has no calculated time the combined
 * value is null (unknown) — never estimated from the known leg.
 */
export function combinedCommuteMinutes(
  first: CommuteResult | undefined,
  second: CommuteResult | undefined,
  mode: CommuteSortMode,
): number | null {
  const a = first?.minutes ?? null
  const b = second?.minutes ?? null
  switch (mode) {
    case 'first': return a
    case 'second': return b
    case 'sum': return a !== null && b !== null ? Math.round((a + b) * 10) / 10 : null
    case 'max': return a !== null && b !== null ? Math.max(a, b) : null
  }
}

export interface ApplyCommuteMultiOptions {
  maxMinutes: number | null
  maxMinutes2?: number | null
  filterMode?: CommuteFilterMode
  sortMode?: CommuteSortMode | null
}

/**
 * Apply the (possibly combined) max-minutes filter + optional commute
 * sort for one or two destinations. `results2` is null when no second
 * destination is set. Listings without a result (no coords, demo, beyond
 * cap, no route) are excluded only when a cap applies to that leg (or to
 * the sum); sorting puts unknown criterion values last, never inventing
 * a value. Relative order is otherwise preserved (stable sort).
 */
export function applyCommuteMulti<T extends { id: string }>(
  items: T[],
  results: Map<string, CommuteResult>,
  results2: Map<string, CommuteResult> | null,
  options: ApplyCommuteMultiOptions,
): T[] {
  const { maxMinutes, maxMinutes2 = null, filterMode = 'each', sortMode = null } = options
  let out = items
  if (results2 !== null && filterMode === 'sum' && maxMinutes !== null) {
    out = out.filter((item) => {
      const sum = combinedCommuteMinutes(results.get(item.id), results2.get(item.id), 'sum')
      return sum !== null && sum <= maxMinutes
    })
  } else if (maxMinutes !== null || (results2 !== null && maxMinutes2 !== null)) {
    out = out.filter((item) => {
      if (maxMinutes !== null) {
        const minutes = results.get(item.id)?.minutes ?? null
        if (minutes === null || minutes > maxMinutes) return false
      }
      if (results2 !== null && maxMinutes2 !== null) {
        const minutes = results2.get(item.id)?.minutes ?? null
        if (minutes === null || minutes > maxMinutes2) return false
      }
      return true
    })
  }
  if (sortMode !== null) {
    out = [...out].sort((a, b) => {
      const ma = combinedCommuteMinutes(results.get(a.id), results2?.get(a.id), sortMode)
      const mb = combinedCommuteMinutes(results.get(b.id), results2?.get(b.id), sortMode)
      if (ma === null && mb === null) return 0
      if (ma === null) return 1
      if (mb === null) return -1
      return ma - mb
    })
  }
  return out
}

/** Single-destination form, kept for existing callers/tests. */
export function applyCommute<T extends { id: string }>(
  items: T[],
  results: Map<string, CommuteResult>,
  maxMinutes: number | null,
  sortByCommute: boolean,
): T[] {
  return applyCommuteMulti(items, results, null, {
    maxMinutes,
    sortMode: sortByCommute ? 'first' : null,
  })
}

export function formatCommute(r: CommuteResult): string | null {
  if (r.minutes === null) return null
  const mins = r.minutes < 1 ? '<1 min' : `${Math.round(r.minutes)} min`
  return r.distanceKm !== null ? `${mins} · ${r.distanceKm} km` : mins
}
