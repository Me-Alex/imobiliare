import type { Property, Zone } from '@/lib/types'
import {
  computePlatformMedianPricePerSqm,
  computeZoneEvidence,
  type ZoneEvidence,
} from '@/lib/zone-evidence'
import { OSM_CATEGORIES, type OsmCategoryKey, type OsmNearbyResult } from '@/lib/osm-nearby'

/**
 * Side-by-side zone comparison (Phase 42).
 *
 * Columns stay in the order the user selected them — this module never
 * sorts, ranks, scores or crowns a winner. A delta is only computed
 * when both sides have a credible median (zone-evidence sample floor),
 * and it always carries both sample sizes. When the two interquartile
 * ranges overlap, that is reported alongside the delta: a median gap
 * inside overlapping spreads is not a clear separation, and the UI
 * must not present it as one. Demo listings are excluded by
 * zone-evidence and counted; demo zones are labelled and get no OSM
 * fetch. The orientative `avgPriceSqm` reference is never used in any
 * delta.
 */

/** Zones that can sit side by side at once. */
export const MAX_COMPARE_ZONES = 4
/** Below this sample a shown median/delta is flagged as a weak basis. */
export const COMPARE_SMALL_SAMPLE = 8
/** Query parameter carrying the selection: /zone?compara=slug1,slug2 */
export const ZONE_COMPARE_PARAM = 'compara'

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i

export function parseZoneCompareParam(search: string): string[] {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const raw = params.get(ZONE_COMPARE_PARAM) ?? ''
  const slugs: string[] = []
  for (const part of raw.split(',')) {
    let slug = part.trim()
    try {
      slug = decodeURIComponent(slug)
    } catch {
      continue
    }
    if (SLUG_PATTERN.test(slug) && !slugs.includes(slug)) slugs.push(slug)
  }
  return slugs
}

export function buildZoneCompareUrl(slugs: string[]): string {
  const unique = [...new Set(slugs.filter((slug) => SLUG_PATTERN.test(slug)))].slice(
    0,
    MAX_COMPARE_ZONES,
  )
  return unique.length
    ? `/zone?${ZONE_COMPARE_PARAM}=${unique.map(encodeURIComponent).join(',')}#comparare-zone`
    : '/zone#comparare-zone'
}

/** Toggle one slug; adding beyond the cap is a no-op (UI disables it). */
export function toggleZoneCompareSelection(selected: string[], slug: string): string[] {
  if (selected.includes(slug)) return selected.filter((item) => item !== slug)
  if (selected.length >= MAX_COMPARE_ZONES) return selected
  return [...selected, slug]
}

export interface ZoneCompareSelection {
  /** Known zones in selection order, capped at MAX_COMPARE_ZONES. */
  selected: Zone[]
  /** Slugs that match no zone — reported, never silently dropped. */
  unknownSlugs: string[]
  /** Known slugs beyond the cap — reported, never silently dropped. */
  truncatedSlugs: string[]
}

export function selectCompareZones(zones: Zone[], slugs: string[]): ZoneCompareSelection {
  const bySlug = new Map(zones.map((zone) => [zone.slug, zone]))
  const selected: Zone[] = []
  const unknownSlugs: string[] = []
  const truncatedSlugs: string[] = []
  for (const slug of [...new Set(slugs)]) {
    const zone = bySlug.get(slug)
    if (!zone) unknownSlugs.push(slug)
    else if (selected.length >= MAX_COMPARE_ZONES) truncatedSlugs.push(slug)
    else selected.push(zone)
  }
  return { selected, unknownSlugs, truncatedSlugs }
}

export interface MedianDelta {
  /** This median minus the reference median, €/m². */
  eurPerSqm: number
  /** Relative to the reference median; null if it is not positive. */
  percent: number | null
  /** Sample behind this side's median. */
  sample: number
  /** Sample behind the reference median. */
  referenceSample: number
  /** Either side below COMPARE_SMALL_SAMPLE: read with caution. */
  weakBasis: boolean
}

function medianDelta(
  median: number | null,
  sample: number,
  referenceMedian: number | null,
  referenceSample: number,
): MedianDelta | null {
  if (median === null || referenceMedian === null) return null
  return {
    eurPerSqm: median - referenceMedian,
    percent: referenceMedian > 0 ? ((median - referenceMedian) / referenceMedian) * 100 : null,
    sample,
    referenceSample,
    weakBasis: sample < COMPARE_SMALL_SAMPLE || referenceSample < COMPARE_SMALL_SAMPLE,
  }
}

/** True/false when both IQRs exist; null when either is unavailable. */
function iqrOverlap(a: ZoneEvidence, b: ZoneEvidence): boolean | null {
  if (
    a.pricePerSqmQ1 === null ||
    a.pricePerSqmQ3 === null ||
    b.pricePerSqmQ1 === null ||
    b.pricePerSqmQ3 === null
  ) {
    return null
  }
  return a.pricePerSqmQ1 <= b.pricePerSqmQ3 && b.pricePerSqmQ1 <= a.pricePerSqmQ3
}

export interface ZoneCompareColumn {
  zone: Zone
  evidence: ZoneEvidence
  /** First selected zone: deltas are measured against it. */
  isReference: boolean
  /** Null for the reference itself or when either median is missing. */
  medianVsReference: MedianDelta | null
  /** Null when either IQR is unavailable (sample below quartile floor). */
  iqrOverlapWithReference: boolean | null
  /** Null when the zone or platform median is missing. */
  medianVsPlatform: MedianDelta | null
}

export type ZoneCompareNoteCode =
  | 'single_zone'
  | 'insufficient_median'
  | 'small_sample'
  | 'iqr_overlap'
  | 'demo_zone'
  | 'demo_listings_excluded'
  | 'insufficient_rent'

export interface ZoneCompareNote {
  code: ZoneCompareNoteCode
  zoneSlug: string | null
}

export interface ZoneComparison {
  /** Selection order preserved — deliberately not ranked. */
  columns: ZoneCompareColumn[]
  platform: { median: number | null; sample: number }
  notes: ZoneCompareNote[]
}

export function buildZoneComparison(
  selected: Zone[],
  properties: Property[],
  now: Date = new Date(),
): ZoneComparison {
  const platform = computePlatformMedianPricePerSqm(properties)
  const evidences = selected.map((zone) => computeZoneEvidence(properties, zone.name, now))
  const reference = evidences[0]
  const notes: ZoneCompareNote[] = []
  if (selected.length === 1) notes.push({ code: 'single_zone', zoneSlug: null })

  const columns = selected.map((zone, index): ZoneCompareColumn => {
    const evidence = evidences[index] as ZoneEvidence
    const isReference = index === 0
    const overlap =
      !isReference && reference ? iqrOverlap(evidence, reference) : null
    if (zone.isDemo) notes.push({ code: 'demo_zone', zoneSlug: zone.slug })
    if (evidence.demoListings > 0) {
      notes.push({ code: 'demo_listings_excluded', zoneSlug: zone.slug })
    }
    if (evidence.medianPricePerSqm === null) {
      notes.push({ code: 'insufficient_median', zoneSlug: zone.slug })
    } else if (evidence.saleSample < COMPARE_SMALL_SAMPLE) {
      notes.push({ code: 'small_sample', zoneSlug: zone.slug })
    }
    if (evidence.medianRent === null) {
      notes.push({ code: 'insufficient_rent', zoneSlug: zone.slug })
    }
    if (overlap) notes.push({ code: 'iqr_overlap', zoneSlug: zone.slug })
    return {
      zone,
      evidence,
      isReference,
      medianVsReference:
        !isReference && reference
          ? medianDelta(
              evidence.medianPricePerSqm,
              evidence.saleSample,
              reference.medianPricePerSqm,
              reference.saleSample,
            )
          : null,
      iqrOverlapWithReference: overlap,
      medianVsPlatform: medianDelta(
        evidence.medianPricePerSqm,
        evidence.saleSample,
        platform.median,
        platform.sample,
      ),
    }
  })

  return { columns, platform, notes }
}

/** Shape returned by GET /api/zones/[slug]/osm (Phase 5 slice 7). */
export interface ZoneOsmApiResponse {
  status: string
  coordinatedListings?: number
  minimumListings?: number
  fetchedAt?: string
  result?: OsmNearbyResult
}

export interface ZoneOsmCategoryCount {
  key: OsmCategoryKey
  label: string
  /** Named, deduped OSM points in radius; null when not available. */
  count: number | null
  nearestName: string | null
  nearestDistanceM: number | null
}

export type ZoneOsmStatus = 'ok' | 'insufficient_listings' | 'unavailable' | 'demo' | 'not_found'

export interface ZoneOsmSummary {
  status: ZoneOsmStatus
  categories: ZoneOsmCategoryCount[]
  /** Sum of category counts; null unless status is ok. */
  totalNamed: number | null
  radiusM: number | null
  coordinatedListings: number | null
  minimumListings: number | null
  fetchedAt: string | null
}

/**
 * Normalise one zone's OSM response for the comparison table. A demo
 * zone never gets counts (the UI does not even fetch); a malformed or
 * missing ok payload degrades to unavailable, never to zeroes — zero
 * mapped points and no data are different statements.
 */
export function summarizeZoneOsm(
  zone: Zone,
  response: ZoneOsmApiResponse | null | undefined,
): ZoneOsmSummary {
  const empty: ZoneOsmCategoryCount[] = OSM_CATEGORIES.map(({ key, label }) => ({
    key,
    label,
    count: null,
    nearestName: null,
    nearestDistanceM: null,
  }))
  const base: ZoneOsmSummary = {
    status: 'unavailable',
    categories: empty,
    totalNamed: null,
    radiusM: null,
    coordinatedListings:
      typeof response?.coordinatedListings === 'number' ? response.coordinatedListings : null,
    minimumListings:
      typeof response?.minimumListings === 'number' ? response.minimumListings : null,
    fetchedAt: typeof response?.fetchedAt === 'string' ? response.fetchedAt : null,
  }
  if (zone.isDemo) return { ...base, status: 'demo' }
  if (!response) return base
  if (response.status === 'insufficient_listings') {
    return { ...base, status: 'insufficient_listings' }
  }
  if (response.status === 'zone_not_found' || response.status === 'not_found') {
    return { ...base, status: 'not_found' }
  }
  if (response.status !== 'ok' || !response.result) return base

  const categories = OSM_CATEGORIES.map(({ key, label }): ZoneOsmCategoryCount => {
    const found = response.result?.categories.find((category) => category.key === key)
    if (!found || !Number.isFinite(found.count) || found.count < 0) {
      return { key, label, count: null, nearestName: null, nearestDistanceM: null }
    }
    const nearest = found.nearest[0]
    return {
      key,
      label,
      count: found.count,
      nearestName: nearest?.name ?? null,
      nearestDistanceM: nearest?.distanceM ?? null,
    }
  })
  if (categories.some((category) => category.count === null)) return base
  return {
    ...base,
    status: 'ok',
    categories,
    totalNamed: categories.reduce((sum, category) => sum + (category.count ?? 0), 0),
    radiusM: response.result.radiusM,
  }
}
