import type { Property } from '@/lib/types'
import {
  median,
  normalizeZoneName,
  quantile,
  transactionKind,
} from '@/lib/zone-evidence'

/**
 * Comparable-based valuation (Phase 7 slice 3).
 *
 * Replaces the previous AI valuation, which asked a language model to
 * invent an estimate, a market trend and three "comparable" properties,
 * with a hardcoded 2.200 €/m² fallback when the model failed. Nothing
 * here is invented:
 *
 * - The estimate is the median €/m² of real, published, non-demo EUR
 *   listings, multiplied by the subject area.
 * - The range is the interquartile range (Q1–Q3) of those listings'
 *   €/m², or min–max when the sample is too small for quartiles.
 * - Comparables are actual listings, linked by slug.
 * - No adjustment coefficients are applied for floor, year or condition:
 *   the platform has no verified source for such coefficients, so those
 *   factors are listed as explicitly unquantified instead of being
 *   priced with made-up percentages. Rooms / area-band subgroup medians
 *   are shown as data-derived sensitivity lines when their subgroup is
 *   large enough — derived from the same listings, never applied
 *   silently to the headline figure.
 * - Below the minimum sample the result is an explicit
 *   insufficient-data state with the counts that were found.
 */

export const VALUATION_METHOD = 'comparables-v1' as const
/** Below this many comparables no estimate is shown. */
export const MIN_VALUATION_SAMPLE = 3
/** A tier with at least this many comparables is preferred over widening. */
export const PREFERRED_VALUATION_SAMPLE = 8
/** Quartiles need at least this many comparables (matches zone evidence). */
export const MIN_QUARTILE_SAMPLE = 4
const MAX_COMPARABLES_SHOWN = 8

export interface ValuationInput {
  type: string
  transaction: string
  zone: string
  sector?: string | null
  areaSqm: number
  rooms: number
  floor?: number | null
  yearBuilt?: number | null
  condition?: string | null
}

export type ValuationTier =
  | 'zone-type'
  | 'zone'
  | 'sector-type'
  | 'platform-type'
  | 'platform'

export interface ValuationComparable {
  id: string
  title: string
  slug: string
  zone: string
  type: string
  price: number
  areaSqm: number
  rooms: number
  pricePerSqm: number
}

export interface ValuationSensitivityLine {
  label: string
  sample: number
  medianPricePerSqm: number
  impliedValue: number
}

export interface ValuationEstimate {
  status: 'estimated'
  method: typeof VALUATION_METHOD
  computedAt: string
  transactionKind: 'sale' | 'rent'
  tier: ValuationTier
  tierLabel: string
  /** Comparables the estimate is computed from. */
  sample: number
  /** Demo listings excluded from the sample. */
  demoExcluded: number
  /** Non-EUR / unusable listings excluded from the sample. */
  unusableExcluded: number
  medianPricePerSqm: number
  estimatedValue: number
  rangeLow: number
  rangeHigh: number
  rangeBasis: 'interquartile' | 'min-max'
  comparables: ValuationComparable[]
  sensitivity: ValuationSensitivityLine[]
  /** Factors the user supplied that are NOT priced (no verified coefficient). */
  unquantifiedFactors: string[]
  /** ISO date of the newest comparable listing, when known. */
  newestComparableAt: string | null
}

export interface ValuationInsufficient {
  status: 'insufficient_data'
  method: typeof VALUATION_METHOD
  computedAt: string
  transactionKind: 'sale' | 'rent'
  /** Real usable comparables found at the widest tier. */
  sample: number
  demoExcluded: number
  unusableExcluded: number
  /** Usable comparables per tier, so the gap is visible, not vague. */
  tierCounts: { tier: ValuationTier; label: string; count: number }[]
  unquantifiedFactors: string[]
}

export type ValuationResult = ValuationEstimate | ValuationInsufficient

const TIER_LABELS: Record<ValuationTier, string> = {
  'zone-type': 'aceeași zonă și același tip',
  zone: 'aceeași zonă (toate tipurile)',
  'sector-type': 'același sector și același tip',
  'platform-type': 'toată platforma, același tip',
  platform: 'toată platforma (toate tipurile)',
}

/**
 * Form types vs listing types: Garsonieră/Studio listings are stored as
 * apartments on this platform, commercial space as "Comercial".
 */
const TYPE_ALIASES: Record<string, string> = {
  apartament: 'apartament',
  apartment: 'apartament',
  garsoniera: 'apartament',
  studio: 'apartament',
  casa: 'casa',
  house: 'casa',
  vila: 'vila',
  villa: 'vila',
  teren: 'teren',
  land: 'teren',
  comercial: 'comercial',
  'spatiu comercial': 'comercial',
  commercial: 'comercial',
}

export function normalizeValuationType(type: string): string {
  const normalized = normalizeZoneName(type)
  return TYPE_ALIASES[normalized] ?? normalized
}

function unquantifiedFactors(input: ValuationInput): string[] {
  const factors: string[] = []
  if (input.floor !== null && input.floor !== undefined) {
    factors.push(`Etaj ${input.floor} — necuantificat (nu avem un coeficient verificat)`)
  }
  if (input.yearBuilt) {
    factors.push(`An construcție ${input.yearBuilt} — necuantificat (nu avem un coeficient verificat)`)
  }
  if (input.condition) {
    factors.push(`Stare „${input.condition}” — necuantificată (nu avem un coeficient verificat)`)
  }
  return factors
}

interface UsableListing {
  property: Property
  pricePerSqm: number
}

export function estimateValuation(
  properties: Property[],
  input: ValuationInput,
  now: Date = new Date(),
): ValuationResult {
  const kind = transactionKind(input.transaction)
  const transactionKindValue: 'sale' | 'rent' = kind === 'rent' ? 'rent' : 'sale'
  const subjectType = normalizeValuationType(input.type)
  const subjectZone = normalizeZoneName(input.zone)
  const subjectSector = input.sector ? normalizeZoneName(input.sector) : null

  let demoExcluded = 0
  let unusableExcluded = 0
  const usable: UsableListing[] = []
  for (const property of properties) {
    if (transactionKind(property.transaction) !== transactionKindValue) continue
    if (property.isDemo) {
      demoExcluded += 1
      continue
    }
    if (property.currency !== 'EUR' || property.price <= 0 || property.areaSqm <= 0) {
      unusableExcluded += 1
      continue
    }
    usable.push({ property, pricePerSqm: property.price / property.areaSqm })
  }

  const tierFilters: { tier: ValuationTier; test: (p: Property) => boolean }[] = [
    {
      tier: 'zone-type',
      test: (p) =>
        normalizeZoneName(p.zone ?? '') === subjectZone &&
        normalizeValuationType(p.type) === subjectType,
    },
    { tier: 'zone', test: (p) => normalizeZoneName(p.zone ?? '') === subjectZone },
    ...(subjectSector
      ? [
          {
            tier: 'sector-type' as ValuationTier,
            test: (p: Property) =>
              normalizeZoneName(p.sector ?? '') === subjectSector &&
              normalizeValuationType(p.type) === subjectType,
          },
        ]
      : []),
    {
      tier: 'platform-type',
      test: (p) => normalizeValuationType(p.type) === subjectType,
    },
    { tier: 'platform', test: () => true },
  ]

  const tierSamples = tierFilters.map(({ tier, test }) => ({
    tier,
    label: TIER_LABELS[tier],
    listings: usable.filter((u) => test(u.property)),
  }))

  // Narrowest tier with a preferred sample wins; otherwise the narrowest
  // tier that at least meets the minimum; otherwise insufficient data.
  const chosen =
    tierSamples.find((t) => t.listings.length >= PREFERRED_VALUATION_SAMPLE) ??
    tierSamples.find((t) => t.listings.length >= MIN_VALUATION_SAMPLE)

  if (!chosen) {
    const widest = tierSamples[tierSamples.length - 1]
    return {
      status: 'insufficient_data',
      method: VALUATION_METHOD,
      computedAt: now.toISOString(),
      transactionKind: transactionKindValue,
      sample: widest ? widest.listings.length : 0,
      demoExcluded,
      unusableExcluded,
      tierCounts: tierSamples.map((t) => ({
        tier: t.tier,
        label: t.label,
        count: t.listings.length,
      })),
      unquantifiedFactors: unquantifiedFactors(input),
    }
  }

  const perSqm = chosen.listings.map((u) => u.pricePerSqm)
  const medianPerSqm = median(perSqm)
  if (medianPerSqm === null) {
    // Unreachable given the sample check, but never fabricate a figure.
    return {
      status: 'insufficient_data',
      method: VALUATION_METHOD,
      computedAt: now.toISOString(),
      transactionKind: transactionKindValue,
      sample: chosen.listings.length,
      demoExcluded,
      unusableExcluded,
      tierCounts: tierSamples.map((t) => ({
        tier: t.tier,
        label: t.label,
        count: t.listings.length,
      })),
      unquantifiedFactors: unquantifiedFactors(input),
    }
  }

  const useQuartiles = perSqm.length >= MIN_QUARTILE_SAMPLE
  const lowPerSqm = useQuartiles ? quantile(perSqm, 0.25) : Math.min(...perSqm)
  const highPerSqm = useQuartiles ? quantile(perSqm, 0.75) : Math.max(...perSqm)

  // Sensitivity lines derived from the same sample: same-rooms subgroup
  // and similar-area subgroup. Shown, never silently applied.
  const sensitivity: ValuationSensitivityLine[] = []
  const subgroups: { label: string; listings: UsableListing[] }[] = [
    {
      label: `Doar anunțuri cu ${input.rooms} ${input.rooms === 1 ? 'cameră' : 'camere'}`,
      listings: chosen.listings.filter((u) => u.property.rooms === input.rooms),
    },
    {
      label: 'Doar anunțuri cu suprafață similară (±30%)',
      listings: chosen.listings.filter(
        (u) =>
          u.property.areaSqm >= input.areaSqm * 0.7 &&
          u.property.areaSqm <= input.areaSqm * 1.3,
      ),
    },
  ]
  for (const subgroup of subgroups) {
    if (subgroup.listings.length < MIN_VALUATION_SAMPLE) continue
    if (subgroup.listings.length === chosen.listings.length) continue
    const subgroupMedian = median(subgroup.listings.map((u) => u.pricePerSqm))
    if (subgroupMedian === null) continue
    sensitivity.push({
      label: subgroup.label,
      sample: subgroup.listings.length,
      medianPricePerSqm: Math.round(subgroupMedian),
      impliedValue: Math.round(subgroupMedian * input.areaSqm),
    })
  }

  // Nearest comparables first: relative area difference, then rooms diff.
  const comparables = [...chosen.listings]
    .sort((a, b) => {
      const areaDiffA = Math.abs(a.property.areaSqm - input.areaSqm) / input.areaSqm
      const areaDiffB = Math.abs(b.property.areaSqm - input.areaSqm) / input.areaSqm
      if (areaDiffA !== areaDiffB) return areaDiffA - areaDiffB
      return (
        Math.abs(a.property.rooms - input.rooms) -
        Math.abs(b.property.rooms - input.rooms)
      )
    })
    .slice(0, MAX_COMPARABLES_SHOWN)
    .map((u) => ({
      id: u.property.id,
      title: u.property.title,
      slug: u.property.slug,
      zone: u.property.zone,
      type: u.property.type,
      price: u.property.price,
      areaSqm: u.property.areaSqm,
      rooms: u.property.rooms,
      pricePerSqm: Math.round(u.pricePerSqm),
    }))

  const createdTimes = chosen.listings
    .map((u) => new Date(u.property.createdAt).getTime())
    .filter((t) => Number.isFinite(t))

  return {
    status: 'estimated',
    method: VALUATION_METHOD,
    computedAt: now.toISOString(),
    transactionKind: transactionKindValue,
    tier: chosen.tier,
    tierLabel: chosen.label,
    sample: chosen.listings.length,
    demoExcluded,
    unusableExcluded,
    medianPricePerSqm: Math.round(medianPerSqm),
    estimatedValue: Math.round(medianPerSqm * input.areaSqm),
    rangeLow: Math.round((lowPerSqm ?? medianPerSqm) * input.areaSqm),
    rangeHigh: Math.round((highPerSqm ?? medianPerSqm) * input.areaSqm),
    rangeBasis: useQuartiles ? 'interquartile' : 'min-max',
    comparables,
    sensitivity,
    unquantifiedFactors: unquantifiedFactors(input),
    newestComparableAt: createdTimes.length
      ? new Date(Math.max(...createdTimes)).toISOString()
      : null,
  }
}
