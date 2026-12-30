/**
 * Map depth (Phase 22): straight-line radius bands + listing heat cells.
 *
 * Honesty constraints:
 * - Bands are concentric circles of straight-line (haversine) distance.
 *   They are NOT isochrones and NOT travel time: no road network, no
 *   traffic, no walking/transit claim is made anywhere. Real driving
 *   time stays in the commute panel (OSRM), labelled separately.
 * - Heat cells aggregate only the listings actually loaded for the
 *   current catalog filters. Demo listings are excluded from every
 *   count/median and reported separately; listings without coordinates
 *   cannot be placed and are counted, never guessed onto the map.
 * - Price heat is the median sale €/m² per cell (EUR sale listings with
 *   price > 0 and area > 0 only; rent is never mixed in). A median is
 *   shown only with at least MIN_MEDIAN_SAMPLE samples — below that the
 *   cell is "insufficient sample", with its real n= still displayed.
 * - Below MIN_HEAT_LISTINGS real located listings the heat layer is
 *   insufficient overall: a pattern drawn from a handful of pins would
 *   imply a market shape that the data does not support.
 */
import { hasCoordinates, haversineKm, type MapBounds } from './map-area'
import { median, transactionKind, MIN_MEDIAN_SAMPLE } from './zone-evidence'

/** Explicit row shape consumed here — a structural subset of Property. */
export interface MapDepthRow {
  id: string
  lat: number | null | undefined
  lng: number | null | undefined
  price: number
  currency: string
  areaSqm: number
  transaction: string
  zone?: string | null
  isDemo?: boolean
}

export interface MapDepthCenter {
  lat: number
  lng: number
}

export function isValidMapDepthCenter(
  center: MapDepthCenter | null | undefined,
): center is MapDepthCenter {
  return (
    !!center &&
    Number.isFinite(center.lat) &&
    Number.isFinite(center.lng) &&
    center.lat >= -90 &&
    center.lat <= 90 &&
    center.lng >= -180 &&
    center.lng <= 180 &&
    !(center.lat === 0 && center.lng === 0)
  )
}

/** Sale €/m² usable for a median, or null (rent / non-EUR / bad numbers). */
export function salePricePerSqm(row: MapDepthRow): number | null {
  if (row.isDemo) return null
  if (transactionKind(row.transaction) !== 'sale') return null
  if (row.currency !== 'EUR') return null
  if (!Number.isFinite(row.price) || row.price <= 0) return null
  if (!Number.isFinite(row.areaSqm) || row.areaSqm <= 0) return null
  return row.price / row.areaSqm
}

function medianOrNull(values: number[]): number | null {
  return values.length >= MIN_MEDIAN_SAMPLE ? median(values) : null
}

// ── Radius bands (straight-line distance, not travel time) ─────────────

/** Outer edge of each band, km from the centre. */
export const RADIUS_BANDS_KM = [0.5, 1, 2, 3, 5] as const

export interface RadiusBand {
  /** Annulus label, e.g. "0,5–1 km" (plus a final "> 5 km" band). */
  label: string
  minKm: number
  /** Null for the open-ended outer band. */
  maxKm: number | null
  /** Real (non-demo) located listings in this annulus. */
  count: number
  /** Demo listings in this annulus — excluded from count/median. */
  demoCount: number
  /** Sale €/m² samples behind the median. */
  priceSample: number
  /** Median sale €/m², null when priceSample < MIN_MEDIAN_SAMPLE. */
  medianPricePerSqm: number | null
}

export interface RadiusBandSummary {
  center: MapDepthCenter
  bands: RadiusBand[]
  /** Real located listings considered (all bands summed). */
  locatedReal: number
  demoLocated: number
  withoutCoordinates: number
}

function formatKm(km: number): string {
  return km.toLocaleString('ro-RO', { maximumFractionDigits: 1 })
}

export function radiusBandLabel(minKm: number, maxKm: number | null): string {
  return maxKm === null
    ? `> ${formatKm(minKm)} km`
    : `${formatKm(minKm)}–${formatKm(maxKm)} km`
}

/**
 * Annulus counts around a centre. Returns null for an invalid centre —
 * the caller shows "choose a centre" instead of inventing one.
 */
export function radiusBandSummary(
  rows: MapDepthRow[],
  center: MapDepthCenter | null | undefined,
): RadiusBandSummary | null {
  if (!isValidMapDepthCenter(center)) return null

  const edges: { minKm: number; maxKm: number | null }[] = []
  let previous = 0
  for (const km of RADIUS_BANDS_KM) {
    edges.push({ minKm: previous, maxKm: km })
    previous = km
  }
  edges.push({ minKm: previous, maxKm: null })

  const buckets = edges.map(() => ({
    count: 0,
    demoCount: 0,
    priceValues: [] as number[],
  }))
  let locatedReal = 0
  let demoLocated = 0
  let withoutCoordinates = 0

  for (const row of rows) {
    if (!hasCoordinates(row)) {
      withoutCoordinates += 1
      continue
    }
    const distance = haversineKm(row, center)
    const index = edges.findIndex(
      (edge) => edge.maxKm === null || distance <= edge.maxKm,
    )
    const bucket = buckets[index]!
    if (row.isDemo) {
      bucket.demoCount += 1
      demoLocated += 1
      continue
    }
    bucket.count += 1
    locatedReal += 1
    const perSqm = salePricePerSqm(row)
    if (perSqm !== null) bucket.priceValues.push(perSqm)
  }

  return {
    center,
    bands: edges.map((edge, index) => {
      const bucket = buckets[index]!
      return {
        label: radiusBandLabel(edge.minKm, edge.maxKm),
        minKm: edge.minKm,
        maxKm: edge.maxKm,
        count: bucket.count,
        demoCount: bucket.demoCount,
        priceSample: bucket.priceValues.length,
        medianPricePerSqm: medianOrNull(bucket.priceValues),
      }
    }),
    locatedReal,
    demoLocated,
    withoutCoordinates,
  }
}

// ── Heat cells (density / median sale €/m²) ─────────────────────────────

/** Grid step in degrees: ~1.1 km N–S and ~1.1 km E–W at Bucharest. */
export const HEAT_CELL_LAT_DEG = 0.01
export const HEAT_CELL_LNG_DEG = 0.014
/** Below this many real located listings, no heat pattern is claimed. */
export const MIN_HEAT_LISTINGS = 5

export type HeatMode = 'density' | 'price'

export interface HeatCell {
  id: string
  bounds: MapBounds
  center: MapDepthCenter
  /** Real (non-demo) located listings in the cell. */
  count: number
  /** Demo listings in the cell — excluded from count/median. */
  demoCount: number
  /** Sale €/m² samples behind the median. */
  priceSample: number
  /** Median sale €/m², null when priceSample < MIN_MEDIAN_SAMPLE. */
  medianPricePerSqm: number | null
}

export interface HeatSummary {
  cells: HeatCell[]
  locatedReal: number
  demoLocated: number
  withoutCoordinates: number
  /** False when locatedReal < MIN_HEAT_LISTINGS — show no heat pattern. */
  sufficient: boolean
  /** Cells whose median is shown (priceSample >= MIN_MEDIAN_SAMPLE). */
  pricedCells: number
  maxCount: number
  minMedianPricePerSqm: number | null
  maxMedianPricePerSqm: number | null
}

export function heatSummary(rows: MapDepthRow[]): HeatSummary {
  interface Bucket {
    bounds: MapBounds
    count: number
    demoCount: number
    priceValues: number[]
  }
  const buckets = new Map<string, Bucket>()
  let locatedReal = 0
  let demoLocated = 0
  let withoutCoordinates = 0

  for (const row of rows) {
    if (!hasCoordinates(row)) {
      withoutCoordinates += 1
      continue
    }
    const latIndex = Math.floor(row.lat / HEAT_CELL_LAT_DEG)
    const lngIndex = Math.floor(row.lng / HEAT_CELL_LNG_DEG)
    const id = `heat:${latIndex}:${lngIndex}`
    let bucket = buckets.get(id)
    if (!bucket) {
      bucket = {
        bounds: {
          south: latIndex * HEAT_CELL_LAT_DEG,
          north: (latIndex + 1) * HEAT_CELL_LAT_DEG,
          west: lngIndex * HEAT_CELL_LNG_DEG,
          east: (lngIndex + 1) * HEAT_CELL_LNG_DEG,
        },
        count: 0,
        demoCount: 0,
        priceValues: [],
      }
      buckets.set(id, bucket)
    }
    if (row.isDemo) {
      bucket.demoCount += 1
      demoLocated += 1
      continue
    }
    bucket.count += 1
    locatedReal += 1
    const perSqm = salePricePerSqm(row)
    if (perSqm !== null) bucket.priceValues.push(perSqm)
  }

  const cells: HeatCell[] = [...buckets.entries()]
    .map(([id, bucket]) => ({
      id,
      bounds: bucket.bounds,
      center: {
        lat: (bucket.bounds.south + bucket.bounds.north) / 2,
        lng: (bucket.bounds.west + bucket.bounds.east) / 2,
      },
      count: bucket.count,
      demoCount: bucket.demoCount,
      priceSample: bucket.priceValues.length,
      medianPricePerSqm: medianOrNull(bucket.priceValues),
    }))
    // Demo-only cells carry no real signal; they are counted in the
    // summary totals but never drawn as heat.
    .filter((cell) => cell.count > 0)
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))

  const medians = cells
    .map((cell) => cell.medianPricePerSqm)
    .filter((value): value is number => value !== null)

  return {
    cells,
    locatedReal,
    demoLocated,
    withoutCoordinates,
    sufficient: locatedReal >= MIN_HEAT_LISTINGS,
    pricedCells: medians.length,
    maxCount: cells.reduce((max, cell) => Math.max(max, cell.count), 0),
    minMedianPricePerSqm: medians.length ? Math.min(...medians) : null,
    maxMedianPricePerSqm: medians.length ? Math.max(...medians) : null,
  }
}

/**
 * 0..1 intensity for colour scaling. A single distinct value (or a
 * degenerate range) yields a mid intensity rather than a fake gradient.
 */
export function heatIntensity(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) return 0
  if (max <= min) return 0.5
  return Math.min(1, Math.max(0, (value - min) / (max - min)))
}
