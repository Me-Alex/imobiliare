import {
  priceHistoryEntryFromRow,
  type PriceHistorySource,
} from './price-history'
import { median, MIN_MEDIAN_SAMPLE, normalizeZoneName, transactionKind } from './zone-evidence'

/**
 * Zone price index over time (Phase 32), built ONLY from recorded rows in
 * Supabase `property_price_history` (Phase 5 slice 2) joined to the
 * currently published listings they belong to. Nothing is backfilled,
 * interpolated or modelled:
 *
 * - `initial` baseline rows are EXCLUDED. For listings that predated
 *   recording, the baseline carries the price at migration time but is
 *   dated at the listing's created_at, so using it as a dated point
 *   would invent history. A listing therefore enters the index at its
 *   first recorded price CHANGE, not at publication.
 * - Each monthly point is the median of the recorded price in force at
 *   month end: per listing, its latest recorded price at or before that
 *   month. A month with no new recordings keeps the last recorded
 *   prices and says so (`recordingsInMonth: 0`) — that is the recorded
 *   price still in force, not an interpolated value.
 * - The series runs from the first to the last recorded change month in
 *   the zone. It is never extended to today and never filled before
 *   recording began.
 * - Below MIN_MEDIAN_SAMPLE listings the point is an explicit
 *   insufficient-sample state: n= is shown, the median and index are
 *   null. The index base (100) is the first sufficient point.
 * - Sale (median €/m²) and rent (median €/month) are separate series and
 *   never mixed. EUR only; other currencies are excluded and counted.
 * - Demo, unpublished and unknown listings never enter a figure.
 *
 * Known limits, stated in the UI methodology note: zone, area and
 * transaction are the listing's CURRENT values (history rows do not
 * record them), and only listings still published today are included,
 * so the composition changes as listings enter after their first
 * recorded change — every point therefore carries its n=.
 */

/** Bounded history read for the index page (newest first, +1 truncation probe). */
export const PRICE_INDEX_HISTORY_LIMIT = 5000

/** Explicit listing shape this module reads (never another row's typeof). */
export interface PriceIndexListingRow {
  id: string
  zone: string
  transaction: string
  areaSqm: number
  status?: string
  isDemo?: boolean
}

/** One recorded price change, mapped from a `property_price_history` row. */
export interface PriceIndexHistoryRow {
  propertyId: string
  newPrice: number
  currency: string
  changedAt: string
  source: PriceHistorySource
  /**
   * Recorded previous price (Phase 47, for change direction in the
   * monthly market report). Optional only so older constructed rows stay
   * valid; the row mapper always sets it (null on the initial baseline).
   * Absent means direction unknown — never assumed.
   */
  oldPrice?: number | null
  /** Currency of oldPrice when it differed; null/absent = same as currency. */
  oldCurrency?: string | null
}

/** Map one raw history row; null when it cannot be used honestly. */
export function priceIndexHistoryRowFromRow(row: unknown): PriceIndexHistoryRow | null {
  if (typeof row !== 'object' || row === null) return null
  const propertyId = (row as Record<string, unknown>).property_id
  if (typeof propertyId !== 'string' || !propertyId) return null
  const entry = priceHistoryEntryFromRow(row)
  if (!entry) return null
  return {
    propertyId,
    newPrice: entry.newPrice,
    currency: entry.currency,
    changedAt: entry.changedAt,
    source: entry.source,
    oldPrice: entry.oldPrice,
    oldCurrency: entry.oldCurrency ?? null,
  }
}

export type PriceIndexKind = 'sale' | 'rent'

export interface PriceIndexPoint {
  /** Calendar month, `YYYY-MM` (UTC). */
  month: string
  /** Listings with a recorded price in force at month end. */
  sample: number
  /** Recorded price changes inside this month (0 = carried prices only). */
  recordingsInMonth: number
  /** Median €/m² (sale) or €/month (rent); null below the sample floor. */
  medianValue: number | null
  /** 100 at the first sufficient point; null below the floor. */
  index: number | null
  /** % vs the previous sufficient point; null when there is none. */
  changePercentVsPreviousPoint: number | null
  /** Months since the previous sufficient point (1 = adjacent month). */
  monthsSincePreviousPoint: number | null
  sufficient: boolean
}

export interface PriceIndexSeries {
  kind: PriceIndexKind
  points: PriceIndexPoint[]
  /** First sufficient month (index = 100), null when none qualifies. */
  baseMonth: string | null
  firstRecordedMonth: string
  lastRecordedMonth: string
  /** Recorded changes used in this series. */
  recordings: number
  /** Distinct listings that ever entered this series. */
  properties: number
  /** Largest n= across points. */
  maxSample: number
}

export interface ZonePriceIndex {
  /** Most frequent zone spelling among eligible listings. */
  zone: string
  sale: PriceIndexSeries | null
  rent: PriceIndexSeries | null
}

export interface PriceIndexResult {
  zones: ZonePriceIndex[]
  /** Zones with eligible listings but no usable recorded change. */
  zonesWithoutRecordings: string[]
  firstRecordedMonth: string | null
  lastRecordedMonth: string | null
  /** Recorded changes that entered a series. */
  recordingsUsed: number
  /** Baseline rows excluded on purpose (see header). */
  excludedInitial: number
  /** Non-EUR / non-positive / future-dated recordings excluded. */
  excludedUnusable: number
  /** Recordings for demo, unpublished or unknown listings. */
  excludedListing: number
}

function monthKey(timeMs: number): string {
  const date = new Date(timeMs)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function monthIndex(key: string): number {
  const [year, month] = key.split('-').map(Number)
  return (year ?? 0) * 12 + ((month ?? 1) - 1)
}

function monthKeyFromIndex(index: number): string {
  const year = Math.floor(index / 12)
  const month = (index % 12) + 1
  return `${year}-${String(month).padStart(2, '0')}`
}

interface UsableRecording {
  propertyId: string
  value: number
  timeMs: number
  month: string
}

function buildSeries(kind: PriceIndexKind, recordings: UsableRecording[]): PriceIndexSeries {
  const byProperty = new Map<string, UsableRecording[]>()
  for (const recording of recordings) {
    const list = byProperty.get(recording.propertyId) ?? []
    list.push(recording)
    byProperty.set(recording.propertyId, list)
  }
  for (const list of byProperty.values()) list.sort((a, b) => a.timeMs - b.timeMs)

  const months = recordings.map((r) => monthIndex(r.month))
  const first = Math.min(...months)
  const last = Math.max(...months)
  const recordingsByMonth = new Map<string, number>()
  for (const recording of recordings) {
    recordingsByMonth.set(recording.month, (recordingsByMonth.get(recording.month) ?? 0) + 1)
  }

  const points: PriceIndexPoint[] = []
  let baseMedian: number | null = null
  let baseMonth: string | null = null
  let previousSufficient: { monthIdx: number; medianValue: number } | null = null
  let maxSample = 0

  for (let idx = first; idx <= last; idx += 1) {
    const month = monthKeyFromIndex(idx)
    // Price in force at month end: latest recording at or before this month.
    const values: number[] = []
    for (const list of byProperty.values()) {
      let inForce: UsableRecording | null = null
      for (const recording of list) {
        if (monthIndex(recording.month) <= idx) inForce = recording
        else break
      }
      if (inForce) values.push(inForce.value)
    }
    const sample = values.length
    maxSample = Math.max(maxSample, sample)
    const sufficient = sample >= MIN_MEDIAN_SAMPLE
    const medianValue = sufficient ? median(values) : null
    let index: number | null = null
    let changePercent: number | null = null
    let monthsSince: number | null = null
    if (medianValue !== null) {
      if (baseMedian === null) {
        baseMedian = medianValue
        baseMonth = month
      }
      index = (medianValue / baseMedian) * 100
      if (previousSufficient) {
        changePercent =
          ((medianValue - previousSufficient.medianValue) / previousSufficient.medianValue) * 100
        monthsSince = idx - previousSufficient.monthIdx
      }
      previousSufficient = { monthIdx: idx, medianValue }
    }
    points.push({
      month,
      sample,
      recordingsInMonth: recordingsByMonth.get(month) ?? 0,
      medianValue,
      index,
      changePercentVsPreviousPoint: changePercent,
      monthsSincePreviousPoint: monthsSince,
      sufficient,
    })
  }

  return {
    kind,
    points,
    baseMonth,
    firstRecordedMonth: monthKeyFromIndex(first),
    lastRecordedMonth: monthKeyFromIndex(last),
    recordings: recordings.length,
    properties: byProperty.size,
    maxSample,
  }
}

export function computeZonePriceIndex(
  listings: PriceIndexListingRow[],
  historyRows: PriceIndexHistoryRow[],
  now: Date = new Date(),
): PriceIndexResult {
  const eligible = new Map<string, PriceIndexListingRow & { kind: PriceIndexKind }>()
  const zoneSpellings = new Map<string, Map<string, number>>()
  for (const listing of listings) {
    if (listing.isDemo) continue
    if (listing.status !== undefined && listing.status !== 'PUBLISHED') continue
    const zone = listing.zone?.trim()
    if (!zone) continue
    const kind = transactionKind(listing.transaction)
    if (kind === 'other') continue
    eligible.set(listing.id, { ...listing, zone, kind })
    const key = normalizeZoneName(zone)
    const spellings = zoneSpellings.get(key) ?? new Map<string, number>()
    spellings.set(zone, (spellings.get(zone) ?? 0) + 1)
    zoneSpellings.set(key, spellings)
  }

  let excludedInitial = 0
  let excludedUnusable = 0
  let excludedListing = 0
  let recordingsUsed = 0
  const grouped = new Map<string, Record<PriceIndexKind, UsableRecording[]>>()
  const allMonths: string[] = []

  for (const row of historyRows) {
    if (row.source === 'initial') {
      excludedInitial += 1
      continue
    }
    const listing = eligible.get(row.propertyId)
    if (!listing) {
      excludedListing += 1
      continue
    }
    const timeMs = Date.parse(row.changedAt)
    const usablePrice = row.currency === 'EUR' && row.newPrice > 0
    const usableArea = listing.kind === 'rent' || listing.areaSqm > 0
    if (!usablePrice || !usableArea || !Number.isFinite(timeMs) || timeMs > now.getTime()) {
      excludedUnusable += 1
      continue
    }
    const zoneKey = normalizeZoneName(listing.zone)
    const bucket = grouped.get(zoneKey) ?? { sale: [], rent: [] }
    bucket[listing.kind].push({
      propertyId: row.propertyId,
      value: listing.kind === 'sale' ? row.newPrice / listing.areaSqm : row.newPrice,
      timeMs,
      month: monthKey(timeMs),
    })
    grouped.set(zoneKey, bucket)
    recordingsUsed += 1
    allMonths.push(monthKey(timeMs))
  }

  const zoneName = (key: string): string => {
    const spellings = zoneSpellings.get(key)
    if (!spellings) return key
    // Most frequent spelling; ties keep first-seen (stable sort).
    return [...spellings.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? key
  }

  const zones: ZonePriceIndex[] = [...grouped.entries()]
    .map(([key, bucket]) => ({
      zone: zoneName(key),
      sale: bucket.sale.length ? buildSeries('sale', bucket.sale) : null,
      rent: bucket.rent.length ? buildSeries('rent', bucket.rent) : null,
    }))
    .sort((a, b) => {
      const sampleA = Math.max(a.sale?.maxSample ?? 0, a.rent?.maxSample ?? 0)
      const sampleB = Math.max(b.sale?.maxSample ?? 0, b.rent?.maxSample ?? 0)
      return sampleB - sampleA || a.zone.localeCompare(b.zone, 'ro-RO')
    })

  const zonesWithoutRecordings = [...zoneSpellings.keys()]
    .filter((key) => !grouped.has(key))
    .map(zoneName)
    .sort((a, b) => a.localeCompare(b, 'ro-RO'))

  allMonths.sort()
  return {
    zones,
    zonesWithoutRecordings,
    firstRecordedMonth: allMonths[0] ?? null,
    lastRecordedMonth: allMonths[allMonths.length - 1] ?? null,
    recordingsUsed,
    excludedInitial,
    excludedUnusable,
    excludedListing,
  }
}
