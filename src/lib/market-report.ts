import { escapeCsvCell } from './listing-import-export'
import {
  computeZonePriceIndex,
  type PriceIndexHistoryRow,
  type PriceIndexKind,
  type PriceIndexPoint,
  type PriceIndexResult,
} from './price-index'
import {
  median,
  MIN_MEDIAN_SAMPLE,
  MIN_QUARTILE_SAMPLE,
  normalizeZoneName,
  propertyTypeLabel,
  quantile,
  transactionKind,
} from './zone-evidence'

/**
 * Monthly market report generator (Phase 47), built ONLY from recorded
 * platform data: `property_price_history` rows (via the Phase 32 zone
 * price index) joined to the currently published listings, plus a
 * clearly-labelled snapshot of those listings at generation time.
 *
 * Honesty rules:
 * - The report is generated on demand for a chosen month; it is NOT a
 *   stored/archived edition. Re-generating a past month later recomputes
 *   from the listings still published then, so figures can change when
 *   listings are unpublished or their zone/area is edited. The
 *   generation timestamp is part of the report.
 * - Demo listings never enter a figure and are counted as excluded.
 *   `initial` price baselines are excluded (see price-index.ts).
 * - A month before the first or after the last recorded change in a
 *   zone is an explicit gap state — the series is never extended, and
 *   no trend is stated across a gap without naming the gap.
 * - Below MIN_MEDIAN_SAMPLE every median is an insufficient-sample
 *   state with n= shown and no figure.
 * - The snapshot section describes listings published at generation
 *   time, never the report month (unless that month is the current,
 *   partial one — still labelled as of generation).
 * - Orientative zone figures (`avgPriceSqm`, demand) and the legacy
 *   weekly `MarketData` series have no verifiable provenance and are
 *   never used here.
 * - Months are UTC calendar months, matching the price index.
 * - Asking prices only; nothing here is a transaction price or an
 *   ANEVAR valuation.
 *
 * No migration: the report reuses the existing history table and adds
 * no stored state.
 */

/** Explicit listing shape this module reads (never another row's typeof). */
export interface MarketReportListingRow {
  id: string
  zone: string
  transaction: string
  type: string
  price: number
  currency: string
  areaSqm: number
  rooms: number
  status?: string
  isDemo?: boolean
  createdAt: string
}

/** One recorded price change (same explicit shape as the price index). */
export type MarketReportHistoryRow = PriceIndexHistoryRow

export type ReportMonthParse =
  | { ok: true; month: string }
  | { ok: false; reason: 'invalid' | 'future' }

const MONTH_PATTERN = /^(\d{4})-(\d{2})$/

export function currentReportMonth(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
}

function monthIndexOf(month: string): number {
  const match = MONTH_PATTERN.exec(month)
  if (!match) return Number.NaN
  return Number(match[1]) * 12 + (Number(match[2]) - 1)
}

export function shiftReportMonth(month: string, delta: number): string | null {
  const idx = monthIndexOf(month)
  if (!Number.isFinite(idx)) return null
  const shifted = idx + delta
  const year = Math.floor(shifted / 12)
  const monthNumber = (shifted % 12) + 1
  return `${year}-${String(monthNumber).padStart(2, '0')}`
}

/** Validate a `YYYY-MM` report month; future months have no recordings. */
export function parseReportMonth(
  value: string | null | undefined,
  now: Date = new Date(),
): ReportMonthParse {
  if (!value) return { ok: false, reason: 'invalid' }
  const match = MONTH_PATTERN.exec(value.trim())
  if (!match) return { ok: false, reason: 'invalid' }
  const year = Number(match[1])
  const monthNumber = Number(match[2])
  if (year < 2000 || year > 2100 || monthNumber < 1 || monthNumber > 12) {
    return { ok: false, reason: 'invalid' }
  }
  const month = `${match[1]}-${match[2]}`
  if (monthIndexOf(month) > monthIndexOf(currentReportMonth(now))) {
    return { ok: false, reason: 'future' }
  }
  return { ok: true, month }
}

/**
 * Default month when none is chosen: the latest month that actually has
 * usable recordings, else the last complete calendar month. Never the
 * current partial month by default — a partial month presented as a
 * monthly report would overstate its coverage.
 */
export function defaultReportMonth(
  recordedMonths: readonly string[],
  now: Date = new Date(),
): string {
  const current = currentReportMonth(now)
  const usable = recordedMonths
    .filter((month) => monthIndexOf(month) <= monthIndexOf(current))
    .sort()
  const latest = usable[usable.length - 1]
  if (latest) return latest
  return shiftReportMonth(current, -1) ?? current
}

/** Recorded price changes inside the report month, one transaction kind. */
export interface MonthChanges {
  kind: PriceIndexKind
  /** Usable recorded changes in the month (recordings, not listings). */
  recordings: number
  /** Distinct listings with at least one usable recorded change. */
  distinctListings: number
  /** Direction counts over recordings with a comparable previous price. */
  increased: number
  decreased: number
  unchanged: number
  /** Previous price in another currency: no direction/percent stated. */
  currencySwitch: number
  /** No comparable previous price recorded: direction unknown. */
  directionUnknown: number
  /** Recordings with a comparable percent change. */
  percentSample: number
  /** Median percent change; null below the sample floor. */
  medianPercentChange: number | null
}

export type ZoneMonthCellState =
  | 'point'
  | 'insufficient'
  | 'before-first-recorded'
  | 'after-last-recorded'
  | 'no-series'

export interface ZoneMonthCell {
  kind: PriceIndexKind
  state: ZoneMonthCellState
  /** The index point for the month; null unless state is point/insufficient. */
  point: PriceIndexPoint | null
  firstRecordedMonth: string | null
  lastRecordedMonth: string | null
}

export interface ZoneMonthRow {
  zone: string
  sale: ZoneMonthCell
  rent: ZoneMonthCell
}

export interface MarketReportSnapshot {
  /** Real (non-demo) published listings in the loaded catalogue. */
  realListings: number
  demoExcluded: number
  unpublishedExcluded: number
  /** Real published listings without a usable zone name. */
  withoutZone: number
  zonesWithRealListings: number
  saleCount: number
  rentCount: number
  otherTransactionCount: number
  /** Sale listings usable for €/m² (EUR, price > 0, area > 0). */
  saleSample: number
  medianPricePerSqm: number | null
  pricePerSqmQ1: number | null
  pricePerSqmQ3: number | null
  /** Rent listings usable for the rent median (EUR, price > 0). */
  rentSample: number
  medianRent: number | null
  byType: { label: string; count: number }[]
  byRooms: { label: string; count: number }[]
  /**
   * Currently published real listings whose recorded createdAt falls in
   * the report month. Listings created then but since unpublished are
   * absent — this is not a complete count of that month's intake.
   */
  createdInMonthStillPublished: number
  /** Real listings with an invalid or future createdAt (excluded above). */
  createdDateUnusable: number
}

export interface MarketReportCoverage {
  catalogueIsDemo: boolean
  /** Listings in the bounded catalogue load the report was built from. */
  catalogueLoaded: number
  historyUnavailable: boolean
  historyTruncated: boolean
  historyLimit: number
  recordingsUsed: number
  excludedInitial: number
  excludedUnusable: number
  excludedListing: number
  firstRecordedMonth: string | null
  lastRecordedMonth: string | null
  zonesWithoutRecordings: string[]
}

export interface MarketReport {
  month: string
  /** True when the report month is the current, still-running month. */
  monthIsPartial: boolean
  generatedAt: string
  /** Months with at least one usable recording, ascending. */
  recordedMonths: string[]
  changes: MonthChanges[]
  zones: ZoneMonthRow[]
  snapshot: MarketReportSnapshot
  coverage: MarketReportCoverage
  /** Gap/limit statements, shared verbatim by page, CSV and text. */
  gapNotes: string[]
}

export interface MarketReportInput {
  listings: MarketReportListingRow[]
  historyRows: MarketReportHistoryRow[]
  month: string
  now?: Date
  catalogueIsDemo: boolean
  historyUnavailable: boolean
  historyTruncated: boolean
  historyLimit: number
}

function monthKeyOf(timeMs: number): string {
  const date = new Date(timeMs)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

/**
 * Eligibility mirrors computeZonePriceIndex exactly (non-demo, published,
 * named zone, sale/rent) so in-month change counts reconcile with the
 * index points' recordingsInMonth.
 */
function eligibleKinds(
  listings: MarketReportListingRow[],
): Map<string, PriceIndexKind> {
  const eligible = new Map<string, PriceIndexKind>()
  for (const listing of listings) {
    if (listing.isDemo) continue
    if (listing.status !== undefined && listing.status !== 'PUBLISHED') continue
    if (!listing.zone?.trim()) continue
    const kind = transactionKind(listing.transaction)
    if (kind === 'other') continue
    eligible.set(listing.id, kind)
  }
  return eligible
}

function computeMonthChanges(
  listings: MarketReportListingRow[],
  historyRows: MarketReportHistoryRow[],
  month: string,
  now: Date,
): MonthChanges[] {
  const eligible = eligibleKinds(listings)
  const areaById = new Map(listings.map((listing) => [listing.id, listing.areaSqm]))
  const buckets: Record<
    PriceIndexKind,
    {
      recordings: number
      listings: Set<string>
      increased: number
      decreased: number
      unchanged: number
      currencySwitch: number
      directionUnknown: number
      percents: number[]
    }
  > = {
    sale: {
      recordings: 0, listings: new Set(), increased: 0, decreased: 0,
      unchanged: 0, currencySwitch: 0, directionUnknown: 0, percents: [],
    },
    rent: {
      recordings: 0, listings: new Set(), increased: 0, decreased: 0,
      unchanged: 0, currencySwitch: 0, directionUnknown: 0, percents: [],
    },
  }

  for (const row of historyRows) {
    if (row.source === 'initial') continue
    const kind = eligible.get(row.propertyId)
    if (!kind) continue
    const timeMs = Date.parse(row.changedAt)
    if (!Number.isFinite(timeMs) || timeMs > now.getTime()) continue
    if (monthKeyOf(timeMs) !== month) continue
    if (row.currency !== 'EUR' || row.newPrice <= 0) continue
    if (kind === 'sale' && !((areaById.get(row.propertyId) ?? 0) > 0)) continue

    const bucket = buckets[kind]
    bucket.recordings += 1
    bucket.listings.add(row.propertyId)
    const oldPrice = row.oldPrice
    if (oldPrice === null || oldPrice === undefined || !(oldPrice > 0)) {
      bucket.directionUnknown += 1
    } else if (row.oldCurrency && row.oldCurrency !== row.currency) {
      bucket.currencySwitch += 1
    } else {
      if (row.newPrice > oldPrice) bucket.increased += 1
      else if (row.newPrice < oldPrice) bucket.decreased += 1
      else bucket.unchanged += 1
      bucket.percents.push(((row.newPrice - oldPrice) / oldPrice) * 100)
    }
  }

  return (['sale', 'rent'] as const).map((kind) => {
    const bucket = buckets[kind]
    return {
      kind,
      recordings: bucket.recordings,
      distinctListings: bucket.listings.size,
      increased: bucket.increased,
      decreased: bucket.decreased,
      unchanged: bucket.unchanged,
      currencySwitch: bucket.currencySwitch,
      directionUnknown: bucket.directionUnknown,
      percentSample: bucket.percents.length,
      medianPercentChange:
        bucket.percents.length >= MIN_MEDIAN_SAMPLE ? median(bucket.percents) : null,
    }
  })
}

function zoneCell(
  kind: PriceIndexKind,
  series: PriceIndexResult['zones'][number]['sale'],
  month: string,
): ZoneMonthCell {
  if (!series) {
    return {
      kind, state: 'no-series', point: null,
      firstRecordedMonth: null, lastRecordedMonth: null,
    }
  }
  const base = {
    kind,
    firstRecordedMonth: series.firstRecordedMonth,
    lastRecordedMonth: series.lastRecordedMonth,
  }
  if (monthIndexOf(month) < monthIndexOf(series.firstRecordedMonth)) {
    return { ...base, state: 'before-first-recorded', point: null }
  }
  if (monthIndexOf(month) > monthIndexOf(series.lastRecordedMonth)) {
    return { ...base, state: 'after-last-recorded', point: null }
  }
  const point = series.points.find((candidate) => candidate.month === month) ?? null
  if (!point) return { ...base, state: 'no-series', point: null }
  return { ...base, state: point.sufficient ? 'point' : 'insufficient', point }
}

function countByLabel(
  items: MarketReportListingRow[],
  key: (listing: MarketReportListingRow) => string,
): { label: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const item of items) {
    const label = key(item)
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ro-RO'))
}

function computeSnapshot(
  listings: MarketReportListingRow[],
  month: string,
  now: Date,
): MarketReportSnapshot {
  const demoExcluded = listings.filter((listing) => listing.isDemo).length
  const nonDemo = listings.filter((listing) => !listing.isDemo)
  const unpublishedExcluded = nonDemo.filter(
    (listing) => listing.status !== undefined && listing.status !== 'PUBLISHED',
  ).length
  const real = nonDemo.filter(
    (listing) => listing.status === undefined || listing.status === 'PUBLISHED',
  )
  const sale = real.filter((listing) => transactionKind(listing.transaction) === 'sale')
  const rent = real.filter((listing) => transactionKind(listing.transaction) === 'rent')
  const perSqm = sale
    .filter((listing) => listing.currency === 'EUR' && listing.price > 0 && listing.areaSqm > 0)
    .map((listing) => listing.price / listing.areaSqm)
  const rents = rent
    .filter((listing) => listing.currency === 'EUR' && listing.price > 0)
    .map((listing) => listing.price)

  let createdInMonthStillPublished = 0
  let createdDateUnusable = 0
  for (const listing of real) {
    const timeMs = Date.parse(listing.createdAt)
    if (!Number.isFinite(timeMs) || timeMs > now.getTime()) {
      createdDateUnusable += 1
    } else if (monthKeyOf(timeMs) === month) {
      createdInMonthStillPublished += 1
    }
  }

  return {
    realListings: real.length,
    demoExcluded,
    unpublishedExcluded,
    withoutZone: real.filter((listing) => !listing.zone?.trim()).length,
    zonesWithRealListings: new Set(
      real.filter((listing) => listing.zone?.trim()).map((listing) => normalizeZoneName(listing.zone)),
    ).size,
    saleCount: sale.length,
    rentCount: rent.length,
    otherTransactionCount: real.length - sale.length - rent.length,
    saleSample: perSqm.length,
    medianPricePerSqm: perSqm.length >= MIN_MEDIAN_SAMPLE ? median(perSqm) : null,
    pricePerSqmQ1: perSqm.length >= MIN_QUARTILE_SAMPLE ? quantile(perSqm, 0.25) : null,
    pricePerSqmQ3: perSqm.length >= MIN_QUARTILE_SAMPLE ? quantile(perSqm, 0.75) : null,
    rentSample: rents.length,
    medianRent: rents.length >= MIN_MEDIAN_SAMPLE ? median(rents) : null,
    byType: countByLabel(real, (listing) => propertyTypeLabel(listing.type)),
    byRooms: countByLabel(
      real.filter((listing) => listing.rooms > 0),
      (listing) =>
        listing.rooms >= 4 ? '4+ camere' : listing.rooms === 1 ? '1 cameră' : `${listing.rooms} camere`,
    ),
    createdInMonthStillPublished,
    createdDateUnusable,
  }
}

export function buildMarketReport(input: MarketReportInput): MarketReport {
  const now = input.now ?? new Date()
  const month = input.month
  const index = computeZonePriceIndex(input.listings, input.historyRows, now)
  const changes = computeMonthChanges(input.listings, input.historyRows, month, now)
  const snapshot = computeSnapshot(input.listings, month, now)

  const recordedMonthSet = new Set<string>()
  for (const zone of index.zones) {
    for (const series of [zone.sale, zone.rent]) {
      if (!series) continue
      for (const point of series.points) {
        if (point.recordingsInMonth > 0) recordedMonthSet.add(point.month)
      }
    }
  }
  const recordedMonths = [...recordedMonthSet].sort()

  const zones: ZoneMonthRow[] = index.zones.map((zone) => ({
    zone: zone.zone,
    sale: zoneCell('sale', zone.sale, month),
    rent: zoneCell('rent', zone.rent, month),
  }))

  const monthIsPartial = month === currentReportMonth(now)
  const totalRecordingsInMonth = changes.reduce((sum, entry) => sum + entry.recordings, 0)

  const gapNotes: string[] = []
  if (input.catalogueIsDemo) {
    gapNotes.push(
      'Catalogul demonstrativ nu intră niciodată în raport; în acest mediu nu sunt încărcate anunțuri reale publicate, deci raportul nu conține cifre.',
    )
  }
  if (input.historyUnavailable && !input.catalogueIsDemo) {
    gapNotes.push(
      'Istoricul de prețuri nu este încă disponibil în baza de date (migrarea lui nu a fost aplicată sau citirea a eșuat), deci secțiunile pe lună nu au înregistrări; nu le înlocuim cu estimări.',
    )
  }
  if (monthIsPartial) {
    gapNotes.push(
      'Luna raportului este luna curentă, încă în desfășurare: înregistrările sunt cele de până la generare, nu ale unei luni încheiate.',
    )
  }
  if (!input.catalogueIsDemo && !input.historyUnavailable && totalRecordingsInMonth === 0) {
    gapNotes.push(
      'Nicio schimbare de preț utilizabilă nu a fost înregistrată în luna raportului; punctele de indice din lună, dacă există, folosesc prețuri înregistrate anterior, încă în vigoare.',
    )
  }
  if (index.firstRecordedMonth && monthIndexOf(month) < monthIndexOf(index.firstRecordedMonth)) {
    gapNotes.push(
      `Luna raportului este înainte de prima schimbare de preț înregistrată (${index.firstRecordedMonth}); pentru perioada dinaintea înregistrării nu există date și nu estimăm nimic.`,
    )
  }
  if (index.lastRecordedMonth && monthIndexOf(month) > monthIndexOf(index.lastRecordedMonth)) {
    gapNotes.push(
      `Ultima schimbare de preț înregistrată este din ${index.lastRecordedMonth}; seria nu este extinsă până în luna raportului.`,
    )
  }
  if (input.historyTruncated) {
    gapNotes.push(
      `Citirea istoricului este mărginită la cele mai recente ${input.historyLimit} înregistrări; înregistrări mai vechi pot exista neincluse, deci lunile vechi pot fi incomplete.`,
    )
  }
  if (index.zonesWithoutRecordings.length > 0) {
    gapNotes.push(
      `Zone cu anunțuri publicate, dar fără nicio schimbare de preț înregistrată utilizabilă (fără punct de indice): ${index.zonesWithoutRecordings.join(', ')}.`,
    )
  }
  gapNotes.push(
    'Raportul este generat la cerere din anunțurile încă publicate la generare, nu este o ediție arhivată: regenerarea aceleiași luni mai târziu poate da cifre diferite dacă anunțuri au fost retrase sau editate (zonă, suprafață, tranzacție sunt valorile curente).',
  )
  gapNotes.push(
    `Catalogul încărcat este mărginit (${input.listings.length} anunțuri încărcate); pot exista anunțuri publicate neîncărcate, care nu intră în cifre.`,
  )
  gapNotes.push(
    'Prețurile sunt prețuri cerute în anunțuri, nu prețuri de tranzacționare; raportul nu este o evaluare ANEVAR. Valorile orientative pe zonă și seria săptămânală veche nu sunt folosite, pentru că nu au proveniență verificabilă.',
  )

  return {
    month,
    monthIsPartial,
    generatedAt: now.toISOString(),
    recordedMonths,
    changes,
    zones,
    snapshot,
    coverage: {
      catalogueIsDemo: input.catalogueIsDemo,
      catalogueLoaded: input.listings.length,
      historyUnavailable: input.historyUnavailable,
      historyTruncated: input.historyTruncated,
      historyLimit: input.historyLimit,
      recordingsUsed: index.recordingsUsed,
      excludedInitial: index.excludedInitial,
      excludedUnusable: index.excludedUnusable,
      excludedListing: index.excludedListing,
      firstRecordedMonth: index.firstRecordedMonth,
      lastRecordedMonth: index.lastRecordedMonth,
      zonesWithoutRecordings: index.zonesWithoutRecordings,
    },
    gapNotes,
  }
}

export function marketReportFilename(month: string, extension: 'csv' | 'txt'): string {
  return `raport-piata-${month}.${extension}`
}

function fmtNumber(value: number): string {
  return Math.round(value).toLocaleString('ro-RO')
}

function fmtPercent(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`
}

function kindLabel(kind: PriceIndexKind): string {
  return kind === 'sale' ? 'Vânzare' : 'Închiriere'
}

function cellStateLabel(cell: ZoneMonthCell): string {
  switch (cell.state) {
    case 'point':
      return cell.point && cell.point.recordingsInMonth === 0
        ? 'prețuri înregistrate anterior, încă în vigoare (0 înregistrări în lună)'
        : 'punct din înregistrări'
    case 'insufficient':
      return `eșantion insuficient (minim ${MIN_MEDIAN_SAMPLE})`
    case 'before-first-recorded':
      return `înainte de prima înregistrare (${cell.firstRecordedMonth ?? '—'})`
    case 'after-last-recorded':
      return `după ultima înregistrare (${cell.lastRecordedMonth ?? '—'}); seria nu se extinde`
    case 'no-series':
      return 'fără serie înregistrată'
  }
}

/** Plain-text report: exactly the figures the page shows, gaps included. */
export function buildMarketReportText(report: MarketReport): string {
  const lines: string[] = [
    `Raport lunar de piață HQS Imobiliare — ${report.month}${report.monthIsPartial ? ' (lună în desfășurare)' : ''}`,
    `Generat la ${report.generatedAt} din înregistrările platformei. Luni calendaristice UTC.`,
    '',
    'Schimbări de preț înregistrate în lună',
  ]
  for (const entry of report.changes) {
    lines.push(
      `- ${kindLabel(entry.kind)}: ${entry.recordings} înregistrări la ${entry.distinctListings} anunțuri; ` +
        `creșteri ${entry.increased}, scăderi ${entry.decreased}, neschimbate ${entry.unchanged}, ` +
        `schimbare de monedă ${entry.currencySwitch}, direcție necunoscută ${entry.directionUnknown}; ` +
        (entry.medianPercentChange !== null
          ? `variație mediană ${fmtPercent(entry.medianPercentChange)} (n=${entry.percentSample})`
          : `variație mediană neafișată: eșantion insuficient (n=${entry.percentSample}, minim ${MIN_MEDIAN_SAMPLE})`),
    )
  }
  lines.push('', 'Indice pe zone pentru luna raportului')
  if (report.zones.length === 0) {
    lines.push('- Nicio zonă cu schimbări de preț înregistrate utilizabile.')
  }
  for (const row of report.zones) {
    for (const cell of [row.sale, row.rent]) {
      const point = cell.point
      const figure =
        cell.state === 'point' && point && point.medianValue !== null && point.index !== null
          ? `indice ${point.index.toFixed(1)}, mediană ${fmtNumber(point.medianValue)} ${cell.kind === 'sale' ? 'EUR/m²' : 'EUR/lună'}, n=${point.sample}, înregistrări în lună ${point.recordingsInMonth}` +
            (point.changePercentVsPreviousPoint !== null
              ? `, față de punctul suficient anterior ${fmtPercent(point.changePercentVsPreviousPoint)}` +
                (point.monthsSincePreviousPoint !== null && point.monthsSincePreviousPoint > 1
                  ? ` (după o pauză de ${point.monthsSincePreviousPoint - 1} luni fără punct suficient)`
                  : '')
              : ', fără punct suficient anterior')
          : cell.state === 'insufficient' && point
            ? `n=${point.sample}, înregistrări în lună ${point.recordingsInMonth}`
            : 'fără punct'
      lines.push(`- ${row.zone} · ${kindLabel(cell.kind)}: ${figure} — ${cellStateLabel(cell)}`)
    }
  }
  const s = report.snapshot
  lines.push(
    '',
    `Instantaneu la generare (anunțuri publicate acum, nu starea din ${report.month})`,
    `- Anunțuri reale publicate încărcate: ${s.realListings} (vânzare ${s.saleCount}, închiriere ${s.rentCount}, alt tip ${s.otherTransactionCount}); demo excluse ${s.demoExcluded}, nepublicate excluse ${s.unpublishedExcluded}, fără zonă ${s.withoutZone}; zone cu anunțuri reale ${s.zonesWithRealListings}`,
    s.medianPricePerSqm !== null
      ? `- Mediană vânzare ${fmtNumber(s.medianPricePerSqm)} EUR/m² (n=${s.saleSample})` +
          (s.pricePerSqmQ1 !== null && s.pricePerSqmQ3 !== null
            ? `, interval intercuartilic ${fmtNumber(s.pricePerSqmQ1)}–${fmtNumber(s.pricePerSqmQ3)} EUR/m²`
            : `, interval intercuartilic neafișat (minim ${MIN_QUARTILE_SAMPLE})`)
      : `- Mediană vânzare neafișată: eșantion insuficient (n=${s.saleSample}, minim ${MIN_MEDIAN_SAMPLE})`,
    s.medianRent !== null
      ? `- Chirie mediană ${fmtNumber(s.medianRent)} EUR/lună (n=${s.rentSample})`
      : `- Chirie mediană neafișată: eșantion insuficient (n=${s.rentSample}, minim ${MIN_MEDIAN_SAMPLE})`,
    `- Anunțuri create în ${report.month} și încă publicate: ${s.createdInMonthStillPublished} (cele retrase între timp lipsesc; date de creare neutilizabile: ${s.createdDateUnusable})`,
    '',
    'Acoperire și goluri',
    `- Înregistrări folosite în indice: ${report.coverage.recordingsUsed}; prețuri inițiale excluse ${report.coverage.excludedInitial}; neutilizabile excluse ${report.coverage.excludedUnusable}; pentru anunțuri demo/nepublicate/necunoscute excluse ${report.coverage.excludedListing}`,
    ...report.gapNotes.map((note) => `- ${note}`),
  )
  return `${lines.join('\n')}\n`
}

/**
 * CSV report: one row per figure with its n= and state. Insufficient or
 * gap cells export an empty value and the state, never a figure.
 * Cells go through the Phase 36 formula-injection escape.
 */
export function buildMarketReportCsv(report: MarketReport): string {
  const rows: string[][] = [
    ['sectiune', 'zona', 'tranzactie', 'indicator', 'valoare', 'n', 'stare_sau_nota'],
    ['raport', '', '', 'luna', report.month, '', report.monthIsPartial ? 'luna in desfasurare' : ''],
    ['raport', '', '', 'generat_la', report.generatedAt, '', 'generat la cerere, nu editie arhivata'],
  ]
  for (const entry of report.changes) {
    const kind = entry.kind === 'sale' ? 'vanzare' : 'inchiriere'
    rows.push(
      ['schimbari_in_luna', '', kind, 'inregistrari', String(entry.recordings), String(entry.distinctListings), 'n = anunturi distincte'],
      ['schimbari_in_luna', '', kind, 'cresteri', String(entry.increased), '', ''],
      ['schimbari_in_luna', '', kind, 'scaderi', String(entry.decreased), '', ''],
      ['schimbari_in_luna', '', kind, 'neschimbate', String(entry.unchanged), '', ''],
      ['schimbari_in_luna', '', kind, 'schimbare_de_moneda', String(entry.currencySwitch), '', 'fara directie/procent intre monede'],
      ['schimbari_in_luna', '', kind, 'directie_necunoscuta', String(entry.directionUnknown), '', 'pret anterior necomparabil'],
      [
        'schimbari_in_luna', '', kind, 'variatie_mediana_procent',
        entry.medianPercentChange !== null ? entry.medianPercentChange.toFixed(2) : '',
        String(entry.percentSample),
        entry.medianPercentChange !== null ? '' : `esantion insuficient (minim ${MIN_MEDIAN_SAMPLE})`,
      ],
    )
  }
  for (const row of report.zones) {
    for (const cell of [row.sale, row.rent]) {
      const kind = cell.kind === 'sale' ? 'vanzare' : 'inchiriere'
      const point = cell.point
      const medianValue =
        cell.state === 'point' && point !== null ? point.medianValue : null
      const indexValue = cell.state === 'point' && point !== null ? point.index : null
      const hasFigure = medianValue !== null && indexValue !== null
      rows.push(
        [
          'indice_zona', row.zone, kind,
          cell.kind === 'sale' ? 'mediana_eur_mp' : 'chirie_mediana_eur_luna',
          medianValue !== null ? medianValue.toFixed(2) : '',
          point ? String(point.sample) : '',
          cellStateLabel(cell),
        ],
        [
          'indice_zona', row.zone, kind, 'indice',
          indexValue !== null ? indexValue.toFixed(2) : '',
          point ? String(point.sample) : '',
          cellStateLabel(cell),
        ],
        [
          'indice_zona', row.zone, kind, 'inregistrari_in_luna',
          point ? String(point.recordingsInMonth) : '',
          point ? String(point.sample) : '',
          cellStateLabel(cell),
        ],
        [
          'indice_zona', row.zone, kind, 'variatie_fata_de_punctul_anterior_procent',
          hasFigure && point !== null && point.changePercentVsPreviousPoint !== null
            ? point.changePercentVsPreviousPoint.toFixed(2)
            : '',
          point ? String(point.sample) : '',
          point && point.monthsSincePreviousPoint !== null && point.monthsSincePreviousPoint > 1
            ? `dupa o pauza de ${point.monthsSincePreviousPoint - 1} luni fara punct suficient`
            : hasFigure && point !== null && point.changePercentVsPreviousPoint === null
              ? 'fara punct suficient anterior'
              : cellStateLabel(cell),
        ],
      )
    }
  }
  const s = report.snapshot
  rows.push(
    ['instantaneu_la_generare', '', '', 'anunturi_reale_publicate_incarcate', String(s.realListings), '', 'starea la generare, nu in luna raportului'],
    ['instantaneu_la_generare', '', 'vanzare', 'anunturi', String(s.saleCount), '', ''],
    ['instantaneu_la_generare', '', 'inchiriere', 'anunturi', String(s.rentCount), '', ''],
    ['instantaneu_la_generare', '', '', 'demo_excluse', String(s.demoExcluded), '', 'demo nu intra in nicio cifra'],
    [
      'instantaneu_la_generare', '', 'vanzare', 'mediana_eur_mp',
      s.medianPricePerSqm !== null ? s.medianPricePerSqm.toFixed(2) : '',
      String(s.saleSample),
      s.medianPricePerSqm !== null ? '' : `esantion insuficient (minim ${MIN_MEDIAN_SAMPLE})`,
    ],
    [
      'instantaneu_la_generare', '', 'inchiriere', 'chirie_mediana_eur_luna',
      s.medianRent !== null ? s.medianRent.toFixed(2) : '',
      String(s.rentSample),
      s.medianRent !== null ? '' : `esantion insuficient (minim ${MIN_MEDIAN_SAMPLE})`,
    ],
    [
      'instantaneu_la_generare', '', '', 'create_in_luna_si_inca_publicate',
      String(s.createdInMonthStillPublished), '',
      'anunturile retrase intre timp lipsesc',
    ],
  )
  for (const note of report.gapNotes) {
    rows.push(['goluri_si_limite', '', '', 'nota', '', '', note])
  }
  return `${rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n')}\n`
}
