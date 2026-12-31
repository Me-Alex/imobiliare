import type { Property, Zone } from '@/lib/types'
import { assessFreshness } from './listing-freshness'

/**
 * Zone evidence statistics (Phase 3 slice 2).
 *
 * Everything here is computed from the listings actually loaded from the
 * platform — never from the hardcoded orientative zone figures. Demo
 * listings are excluded from every computed figure and counted separately,
 * so a zone whose only listings are demo shows "no credible sample"
 * instead of a fabricated median. Sale and rent are never mixed: the
 * €/m² median uses sale listings only, rent gets its own median.
 */

/** Below this sample size a median is not shown (false precision). */
export const MIN_MEDIAN_SAMPLE = 3
/** Below this sample size quartiles are not shown. */
export const MIN_QUARTILE_SAMPLE = 4

export function normalizeZoneName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('ro-RO')
    .trim()
    .replace(/\s+/g, ' ')
}

export function median(values: number[]): number | null {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (sorted.length === 0) return null
  const mid = Math.floor(sorted.length / 2)
  const upper = sorted[mid]
  if (upper === undefined) return null
  if (sorted.length % 2 === 1) return upper
  const lower = sorted[mid - 1]
  return lower === undefined ? null : (lower + upper) / 2
}

/** Linear-interpolation quantile (same method as numpy's default). */
export function quantile(values: number[], q: number): number | null {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (sorted.length === 0) return null
  if (sorted.length === 1) return sorted[0] ?? null
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q))
  const base = Math.floor(pos)
  const rest = pos - base
  const next = sorted[base + 1]
  const baseValue = sorted[base]
  if (baseValue === undefined) return null
  return next === undefined ? baseValue : baseValue + rest * (next - baseValue)
}

const SALE_VALUES = new Set(['sale', 'vanzare'])
const RENT_VALUES = new Set(['rent', 'inchiriere'])

export function transactionKind(transaction: string): 'sale' | 'rent' | 'other' {
  const normalized = normalizeZoneName(transaction)
  if (SALE_VALUES.has(normalized)) return 'sale'
  if (RENT_VALUES.has(normalized)) return 'rent'
  return 'other'
}

const TYPE_LABELS: Record<string, string> = {
  apartment: 'Apartament',
  apartament: 'Apartament',
  house: 'Casă',
  casa: 'Casă',
  villa: 'Vilă',
  vila: 'Vilă',
  land: 'Teren',
  teren: 'Teren',
  commercial: 'Comercial',
  comercial: 'Comercial',
}

export function propertyTypeLabel(type: string): string {
  return TYPE_LABELS[normalizeZoneName(type)] ?? type
}

export interface ZoneEvidence {
  /** All listings assigned to the zone, demo included. */
  totalListings: number
  demoListings: number
  /** Non-demo listings — the only ones statistics are computed from. */
  realListings: number
  /** Real listings excluded from medians: no signal for >120 days (Phase 81). */
  expiredExcluded: number
  saleCount: number
  rentCount: number
  /** Sale listings usable for €/m² (EUR, price > 0, area > 0, non-demo). */
  saleSample: number
  /** Median sale €/m², null when sample < MIN_MEDIAN_SAMPLE. */
  medianPricePerSqm: number | null
  pricePerSqmQ1: number | null
  pricePerSqmQ3: number | null
  pricePerSqmMin: number | null
  pricePerSqmMax: number | null
  medianSalePrice: number | null
  medianAreaSqm: number | null
  /** Rent listings usable for the rent median (EUR, price > 0, non-demo). */
  rentSample: number
  medianRent: number | null
  byType: { label: string; count: number }[]
  /** Rooms buckets over non-demo listings with rooms > 0: 1, 2, 3, 4+. */
  byRooms: { label: string; count: number }[]
  /** Non-demo listings created in the 30 days before `now`. */
  addedLast30Days: number
  newestListingAt: string | null
}

function countBy<T>(items: T[], key: (item: T) => string): { label: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const item of items) {
    const label = key(item)
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ro-RO'))
}

export function listingsInZone(properties: Property[], zoneName: string): Property[] {
  const target = normalizeZoneName(zoneName)
  return properties.filter((p) => normalizeZoneName(p.zone ?? '') === target)
}

export function computeZoneEvidence(
  properties: Property[],
  zoneName: string,
  now: Date = new Date(),
): ZoneEvidence {
  const listings = listingsInZone(properties, zoneName)
  const realAll = listings.filter((p) => !p.isDemo)
  // Phase 81: expired (unconfirmed >120 days) listings stay in the
  // catalogue with a label but do not move medians. Demo already out.
  const real = realAll.filter((p) => !assessFreshness(p, now).excludedFromMedians)
  const expiredExcluded = realAll.length - real.length
  const sale = real.filter((p) => transactionKind(p.transaction) === 'sale')
  const rent = real.filter((p) => transactionKind(p.transaction) === 'rent')

  const saleSampleListings = sale.filter(
    (p) => p.currency === 'EUR' && p.price > 0 && p.areaSqm > 0,
  )
  const perSqm = saleSampleListings.map((p) => p.price / p.areaSqm)
  const enoughForMedian = perSqm.length >= MIN_MEDIAN_SAMPLE
  const enoughForQuartiles = perSqm.length >= MIN_QUARTILE_SAMPLE

  const rentSampleListings = rent.filter((p) => p.currency === 'EUR' && p.price > 0)
  const rents = rentSampleListings.map((p) => p.price)

  const cutoff = now.getTime() - 30 * 24 * 60 * 60 * 1000
  const createdTimes = real
    .map((p) => new Date(p.createdAt).getTime())
    .filter((t) => Number.isFinite(t))

  return {
    totalListings: listings.length,
    demoListings: listings.length - real.length,
    realListings: real.length,
    expiredExcluded,
    saleCount: sale.length,
    rentCount: rent.length,
    saleSample: perSqm.length,
    medianPricePerSqm: enoughForMedian ? median(perSqm) : null,
    pricePerSqmQ1: enoughForQuartiles ? quantile(perSqm, 0.25) : null,
    pricePerSqmQ3: enoughForQuartiles ? quantile(perSqm, 0.75) : null,
    pricePerSqmMin: enoughForMedian ? Math.min(...perSqm) : null,
    pricePerSqmMax: enoughForMedian ? Math.max(...perSqm) : null,
    medianSalePrice: enoughForMedian ? median(saleSampleListings.map((p) => p.price)) : null,
    medianAreaSqm: enoughForMedian ? median(saleSampleListings.map((p) => p.areaSqm)) : null,
    rentSample: rents.length,
    medianRent: rents.length >= MIN_MEDIAN_SAMPLE ? median(rents) : null,
    byType: countBy(real, (p) => propertyTypeLabel(p.type)),
    byRooms: countBy(
      real.filter((p) => p.rooms > 0),
      (p) => (p.rooms >= 4 ? '4+ camere' : p.rooms === 1 ? '1 cameră' : `${p.rooms} camere`),
    ),
    addedLast30Days: createdTimes.filter((t) => t >= cutoff && t <= now.getTime()).length,
    newestListingAt: createdTimes.length
      ? new Date(Math.max(...createdTimes)).toISOString()
      : null,
  }
}

/**
 * City-wide comparison baseline: median sale €/m² over all non-demo
 * listings on the platform. Null when the overall sample is too small.
 */
export function computePlatformMedianPricePerSqm(properties: Property[]): {
  median: number | null
  sample: number
} {
  const perSqm = properties
    .filter(
      (p) =>
        !p.isDemo &&
        !assessFreshness(p).excludedFromMedians &&
        transactionKind(p.transaction) === 'sale' &&
        p.currency === 'EUR' &&
        p.price > 0 &&
        p.areaSqm > 0,
    )
    .map((p) => p.price / p.areaSqm)
  return {
    median: perSqm.length >= MIN_MEDIAN_SAMPLE ? median(perSqm) : null,
    sample: perSqm.length,
  }
}

export interface ZoneEvidenceRow {
  zone: Zone
  evidence: ZoneEvidence
}

export function aggregateZoneEvidence(
  zones: Zone[],
  properties: Property[],
  now: Date = new Date(),
): ZoneEvidenceRow[] {
  return zones.map((zone) => ({
    zone,
    evidence: computeZoneEvidence(properties, zone.name, now),
  }))
}

export function parsePopularFor(value: string | null | undefined): string[] {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : []
  } catch {
    return []
  }
}
