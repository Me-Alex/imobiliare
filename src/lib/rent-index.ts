import {
  computeZonePriceIndex,
  type PriceIndexHistoryRow,
  type PriceIndexSeries,
} from './price-index'
import { median, MIN_MEDIAN_SAMPLE, normalizeZoneName, transactionKind } from './zone-evidence'

/**
 * Rent index (Phase 65): a rent-only view that keeps two different
 * things visibly apart and never blends them:
 *
 * 1. RECORDED rent changes over time — the monthly platform series and
 *    the per-zone summaries come from the Phase 32 price-index engine
 *    (`computeZonePriceIndex`) over `property_price_history` rows:
 *    `initial` baselines excluded (they would backdate history), a
 *    listing enters at its first recorded change, months with no new
 *    recordings carry the last recorded rents and are labelled as gaps,
 *    the series is never extended before the first or after the last
 *    recording, and medians are hidden below MIN_MEDIAN_SAMPLE with n=
 *    always shown. The platform series is the same engine run over all
 *    rent listings pooled into one bucket, so zone and platform figures
 *    cannot drift apart methodologically.
 * 2. CURRENT ASKING rents — a snapshot median of the rents asked right
 *    now on published listings. This is not a transacted/contracted
 *    rent and not a "market rent"; it is labelled as asking wherever it
 *    appears and is never averaged into the recorded series.
 *
 * EUR only in every figure; other currencies are excluded and counted
 * per currency, never converted or mixed. Demo and unpublished listings
 * never enter a figure and are counted. Declared deposit and advance
 * (Phase 21 rental terms) are reported as their own separate medians —
 * never folded into the rent.
 */

/** Bounded catalogue scan for the rent-index page (stated in the UI). */
export const RENT_INDEX_CATALOGUE_LIMIT = 500

/** Explicit listing shape this module reads (never another row's typeof). */
export interface RentIndexListingRow {
  id: string
  zone: string
  transaction: string
  /** Current asking rent for rental listings. */
  price: number
  currency: string
  areaSqm: number
  status?: string
  isDemo?: boolean
  /** Declared deposit (Phase 21); reported separately, never added to rent. */
  rentalDepositAmount?: number | null
  rentalDepositCurrency?: string | null
  /** Declared months of rent in advance (0 = none declared). */
  rentalAdvanceMonths?: number | null
}

export interface AskingRentFigure {
  /** EUR asking rents in the sample (n=). */
  sample: number
  /** Median asking rent €/month; null below the sample floor. */
  medianRent: number | null
  sufficient: boolean
}

export interface RentIndexZoneRow {
  zone: string
  /** Current asking snapshot for the zone (separate from recorded). */
  asking: AskingRentFigure
  /** Recorded rent changes used for this zone. */
  recordings: number
  /** Distinct listings that ever entered the zone's recorded series. */
  recordedProperties: number
  firstRecordedMonth: string | null
  lastRecordedMonth: string | null
  /** Latest month whose recorded median clears the sample floor. */
  latestSufficient: {
    month: string
    medianRent: number
    sample: number
    index: number
  } | null
  /** True when recordings exist but no month clears the floor. */
  recordedInsufficientOnly: boolean
}

export interface RentIndexGapSummary {
  totalMonths: number
  monthsWithRecordings: number
  /** Months carried on previously recorded rents (0 new recordings). */
  monthsWithoutRecordings: number
  /** Longest consecutive run of months without a new recording. */
  longestGapMonths: number
  /** Months whose median is hidden below the sample floor. */
  insufficientMonths: number
}

export interface RentIndexResult {
  /** Platform-wide recorded series (all zones pooled); null = no recordings. */
  platformSeries: PriceIndexSeries | null
  gaps: RentIndexGapSummary | null
  zones: RentIndexZoneRow[]
  /** Zones with published rent listings but no usable recorded change. */
  zonesWithoutRecordings: string[]
  /** Current asking snapshot, platform-wide. */
  asking: AskingRentFigure
  /** Asking rents in the sample whose listing has no zone recorded. */
  askingWithoutZone: number
  /** Published non-demo rent listings excluded from asking, by currency. */
  askingExcludedByCurrency: { currency: string; count: number }[]
  /** Published non-demo rent listings with a non-positive EUR asking rent. */
  askingExcludedInvalidPrice: number
  /** Declared EUR deposits, separate from rent. */
  deposit: AskingRentFigure
  /** Declared deposits excluded for a non-EUR currency. */
  depositExcludedNonEur: number
  /** Declared advance months (0 = none), separate from rent. */
  advance: { sample: number; medianMonths: number | null; sufficient: boolean }
  /** Demo rent listings excluded from every figure. */
  excludedDemoRent: number
  /** Unpublished rent listings excluded from every figure. */
  excludedUnpublishedRent: number
  /** `initial` baselines for eligible rent listings, excluded on purpose. */
  excludedInitial: number
  /** Non-EUR / non-positive / future-dated recordings for eligible rent listings. */
  excludedUnusableRecordings: number
  /** Eligible rent listings with no zone: in asking, out of recorded series. */
  rentListingsWithoutZone: number
}

function figure(values: number[]): AskingRentFigure {
  const sufficient = values.length >= MIN_MEDIAN_SAMPLE
  return {
    sample: values.length,
    medianRent: sufficient ? median(values) : null,
    sufficient,
  }
}

function gapSummary(series: PriceIndexSeries): RentIndexGapSummary {
  let monthsWithRecordings = 0
  let insufficientMonths = 0
  let longestGapMonths = 0
  let currentGap = 0
  for (const point of series.points) {
    if (point.recordingsInMonth > 0) {
      monthsWithRecordings += 1
      currentGap = 0
    } else {
      currentGap += 1
      longestGapMonths = Math.max(longestGapMonths, currentGap)
    }
    if (!point.sufficient) insufficientMonths += 1
  }
  return {
    totalMonths: series.points.length,
    monthsWithRecordings,
    monthsWithoutRecordings: series.points.length - monthsWithRecordings,
    longestGapMonths,
    insufficientMonths,
  }
}

export function computeRentIndex(
  listings: RentIndexListingRow[],
  historyRows: PriceIndexHistoryRow[],
  now: Date = new Date(),
): RentIndexResult {
  const eligibleRent: RentIndexListingRow[] = []
  let excludedDemoRent = 0
  let excludedUnpublishedRent = 0
  for (const listing of listings) {
    if (transactionKind(listing.transaction) !== 'rent') continue
    if (listing.isDemo) {
      excludedDemoRent += 1
      continue
    }
    if (listing.status !== undefined && listing.status !== 'PUBLISHED') {
      excludedUnpublishedRent += 1
      continue
    }
    eligibleRent.push(listing)
  }
  const eligibleById = new Map(eligibleRent.map((listing) => [listing.id, listing]))

  // --- Current asking snapshot (never blended into the recorded series) ---
  const askingValues: number[] = []
  const askingByZone = new Map<string, number[]>()
  const zoneSpellings = new Map<string, Map<string, number>>()
  const excludedByCurrency = new Map<string, number>()
  let askingWithoutZone = 0
  let askingExcludedInvalidPrice = 0
  let rentListingsWithoutZone = 0
  const depositValues: number[] = []
  let depositExcludedNonEur = 0
  const advanceValues: number[] = []

  for (const listing of eligibleRent) {
    const zone = listing.zone?.trim() ?? ''
    if (!zone) rentListingsWithoutZone += 1
    else {
      const key = normalizeZoneName(zone)
      const spellings = zoneSpellings.get(key) ?? new Map<string, number>()
      spellings.set(zone, (spellings.get(zone) ?? 0) + 1)
      zoneSpellings.set(key, spellings)
    }

    if (listing.currency !== 'EUR') {
      const currency = listing.currency?.trim() || 'necunoscută'
      excludedByCurrency.set(currency, (excludedByCurrency.get(currency) ?? 0) + 1)
    } else if (!(listing.price > 0)) {
      askingExcludedInvalidPrice += 1
    } else {
      askingValues.push(listing.price)
      if (!zone) askingWithoutZone += 1
      else {
        const key = normalizeZoneName(zone)
        const values = askingByZone.get(key) ?? []
        values.push(listing.price)
        askingByZone.set(key, values)
      }
    }

    // Deposit / advance: declared terms, reported separately from rent.
    if (
      listing.rentalDepositAmount !== null &&
      listing.rentalDepositAmount !== undefined &&
      listing.rentalDepositAmount > 0
    ) {
      if (listing.rentalDepositCurrency === 'EUR') depositValues.push(listing.rentalDepositAmount)
      else depositExcludedNonEur += 1
    }
    if (
      listing.rentalAdvanceMonths !== null &&
      listing.rentalAdvanceMonths !== undefined &&
      Number.isFinite(listing.rentalAdvanceMonths) &&
      listing.rentalAdvanceMonths >= 0
    ) {
      advanceValues.push(listing.rentalAdvanceMonths)
    }
  }

  // --- Recorded series via the Phase 32 engine (zone + pooled platform) ---
  // Only zoned rent listings enter the recorded series, exactly as in the
  // zone engine; pooling them under one bucket yields the platform series
  // with identical rules (initial excluded, gaps carried and labelled).
  const zonedRent = eligibleRent.filter((listing) => listing.zone?.trim())
  const zoneResult = computeZonePriceIndex(zonedRent, historyRows, now)
  const pooledResult = computeZonePriceIndex(
    zonedRent.map((listing) => ({ ...listing, zone: 'Platformă' })),
    historyRows,
    now,
  )
  const platformSeries = pooledResult.zones[0]?.rent ?? null

  // Rent-specific exclusion counts (the engine's counts cover all kinds).
  let excludedInitial = 0
  let excludedUnusableRecordings = 0
  for (const row of historyRows) {
    const listing = eligibleById.get(row.propertyId)
    if (!listing || !listing.zone?.trim()) continue
    if (row.source === 'initial') {
      excludedInitial += 1
      continue
    }
    const timeMs = Date.parse(row.changedAt)
    if (row.currency !== 'EUR' || !(row.newPrice > 0) || !Number.isFinite(timeMs) || timeMs > now.getTime()) {
      excludedUnusableRecordings += 1
    }
  }

  const zoneName = (key: string): string => {
    const spellings = zoneSpellings.get(key)
    if (!spellings) return key
    return [...spellings.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? key
  }

  const recordedByZone = new Map<string, PriceIndexSeries>()
  for (const zone of zoneResult.zones) {
    if (zone.rent) recordedByZone.set(normalizeZoneName(zone.zone), zone.rent)
  }

  const zoneKeys = new Set<string>([...zoneSpellings.keys(), ...recordedByZone.keys()])
  const zones: RentIndexZoneRow[] = [...zoneKeys]
    .map((key) => {
      const series = recordedByZone.get(key) ?? null
      let latestSufficient: RentIndexZoneRow['latestSufficient'] = null
      if (series) {
        for (const point of series.points) {
          if (point.sufficient && point.medianValue !== null && point.index !== null) {
            latestSufficient = {
              month: point.month,
              medianRent: point.medianValue,
              sample: point.sample,
              index: point.index,
            }
          }
        }
      }
      return {
        zone: zoneName(key),
        asking: figure(askingByZone.get(key) ?? []),
        recordings: series?.recordings ?? 0,
        recordedProperties: series?.properties ?? 0,
        firstRecordedMonth: series?.firstRecordedMonth ?? null,
        lastRecordedMonth: series?.lastRecordedMonth ?? null,
        latestSufficient,
        recordedInsufficientOnly: series !== null && latestSufficient === null,
      }
    })
    .sort(
      (a, b) =>
        b.recordings - a.recordings ||
        b.asking.sample - a.asking.sample ||
        a.zone.localeCompare(b.zone, 'ro-RO'),
    )

  const advanceFigure = figure(advanceValues)
  return {
    platformSeries,
    gaps: platformSeries ? gapSummary(platformSeries) : null,
    zones,
    zonesWithoutRecordings: zones
      .filter((zone) => zone.recordings === 0)
      .map((zone) => zone.zone)
      .sort((a, b) => a.localeCompare(b, 'ro-RO')),
    asking: figure(askingValues),
    askingWithoutZone,
    askingExcludedByCurrency: [...excludedByCurrency.entries()]
      .map(([currency, count]) => ({ currency, count }))
      .sort((a, b) => b.count - a.count || a.currency.localeCompare(b.currency, 'ro-RO')),
    askingExcludedInvalidPrice,
    deposit: figure(depositValues),
    depositExcludedNonEur,
    advance: {
      sample: advanceFigure.sample,
      medianMonths: advanceFigure.medianRent,
      sufficient: advanceFigure.sufficient,
    },
    excludedDemoRent,
    excludedUnpublishedRent,
    excludedInitial,
    excludedUnusableRecordings,
    rentListingsWithoutZone,
  }
}
