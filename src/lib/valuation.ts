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
 *
 * Phase 41 (valuation depth) adds, from the same sample only:
 * - Dispersion + empirical confidence bands: the central band is the
 *   interquartile range (min–max below the quartile sample); the outer
 *   band is the 10th–90th percentile range and is only shown at
 *   n >= MIN_OUTER_BAND_SAMPLE, otherwise its absence is stated with
 *   the count. These are empirical bands of the observed listings,
 *   NOT a statistical confidence interval for the subject property,
 *   and the UI/report say so. The confidence grade is a transparent
 *   heuristic over (n, IQR/median) with its thresholds returned in
 *   `gradeBasis` — a label about the sample, not a probability.
 * - A sensitivity table: headline row plus data-derived subgroup rows
 *   (zone-only, type-only, rooms same/±1, area similar/smaller/larger,
 *   listed in the last 90 days), each with n=, subgroup median,
 *   implied value and delta vs the headline. Subgroups below the
 *   minimum sample, equal to the whole sample, or identical in
 *   membership to an earlier row are omitted, never padded.
 */

export const VALUATION_METHOD = 'comparables-v2' as const
/** Below this many comparables no estimate is shown. */
export const MIN_VALUATION_SAMPLE = 3
/** A tier with at least this many comparables is preferred over widening. */
export const PREFERRED_VALUATION_SAMPLE = 8
/** Quartiles need at least this many comparables (matches zone evidence). */
export const MIN_QUARTILE_SAMPLE = 4
const MAX_COMPARABLES_SHOWN = 8
/** Percentile (10–90) outer band needs at least this many comparables. */
export const MIN_OUTER_BAND_SAMPLE = 10
/** Confidence-grade heuristic thresholds (see gradeBasis in the result). */
export const GRADE_HIGH_MIN_SAMPLE = 12
export const GRADE_HIGH_MAX_RELATIVE_IQR_PERCENT = 25
export const GRADE_MEDIUM_MIN_SAMPLE = 8
export const GRADE_MEDIUM_MAX_RELATIVE_IQR_PERCENT = 40
/** "Recent listings" sensitivity window, by platform createdAt. */
export const RECENT_LISTING_WINDOW_DAYS = 90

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

export type ValuationConfidenceGrade = 'ridicata' | 'moderata' | 'scazuta'

/** Dispersion of the comparable €/m² sample (Phase 41). */
export interface ValuationDispersion {
  sample: number
  /** Null below MIN_QUARTILE_SAMPLE — quartiles would be false precision. */
  q1PricePerSqm: number | null
  q3PricePerSqm: number | null
  iqrPricePerSqm: number | null
  /** IQR as a percentage of the median, one decimal; null without IQR. */
  relativeIqrPercent: number | null
  minPricePerSqm: number
  maxPricePerSqm: number
  grade: ValuationConfidenceGrade
  gradeLabel: string
  /** The exact heuristic inputs + thresholds behind the grade. */
  gradeBasis: string
}

/**
 * Empirical band of the observed comparables (Phase 41). Deliberately
 * not called a confidence interval: it describes where the comparable
 * listings sit, not a probability that the subject is worth a figure.
 */
export interface ValuationConfidenceBand {
  key: 'central' | 'outer'
  label: string
  basis: 'interquartile' | 'min-max' | 'percentile-10-90'
  coverageLabel: string
  lowPricePerSqm: number
  highPricePerSqm: number
  lowValue: number
  highValue: number
}

/** One sensitivity-table row (Phase 41); headline row has delta 0. */
export interface ValuationSensitivityRow {
  key: string
  dimension: string
  scenario: string
  sample: number
  medianPricePerSqm: number
  impliedValue: number
  deltaValue: number
  /** One decimal; null only if the headline value were 0. */
  deltaPercent: number | null
  isHeadline: boolean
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
  /** Legacy two-line view of the sensitivity table (rooms / area). */
  sensitivity: ValuationSensitivityLine[]
  dispersion: ValuationDispersion
  confidenceBands: ValuationConfidenceBand[]
  /** Why the outer band is absent, or null when it is present. */
  outerBandUnavailableReason: string | null
  sensitivityTable: ValuationSensitivityRow[]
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
  const q1PerSqm = useQuartiles ? quantile(perSqm, 0.25) : null
  const q3PerSqm = useQuartiles ? quantile(perSqm, 0.75) : null
  const lowPerSqm = q1PerSqm ?? Math.min(...perSqm)
  const highPerSqm = q3PerSqm ?? Math.max(...perSqm)

  // --- Phase 41: dispersion, grade, empirical bands -------------------
  const iqrPerSqm =
    q1PerSqm !== null && q3PerSqm !== null ? q3PerSqm - q1PerSqm : null
  const relativeIqrPercent =
    iqrPerSqm !== null && medianPerSqm > 0
      ? Math.round((iqrPerSqm / medianPerSqm) * 1000) / 10
      : null
  const grade: ValuationConfidenceGrade =
    relativeIqrPercent !== null &&
    chosen.listings.length >= GRADE_HIGH_MIN_SAMPLE &&
    relativeIqrPercent <= GRADE_HIGH_MAX_RELATIVE_IQR_PERCENT
      ? 'ridicata'
      : relativeIqrPercent !== null &&
          chosen.listings.length >= GRADE_MEDIUM_MIN_SAMPLE &&
          relativeIqrPercent <= GRADE_MEDIUM_MAX_RELATIVE_IQR_PERCENT
        ? 'moderata'
        : 'scazuta'
  const gradeLabels: Record<ValuationConfidenceGrade, string> = {
    ridicata: 'încredere ridicată în eșantion',
    moderata: 'încredere moderată în eșantion',
    scazuta: 'încredere scăzută în eșantion',
  }
  const formatPercent = (value: number) =>
    `${value.toFixed(1).replace('.', ',')}%`
  const dispersion: ValuationDispersion = {
    sample: chosen.listings.length,
    q1PricePerSqm: q1PerSqm === null ? null : Math.round(q1PerSqm),
    q3PricePerSqm: q3PerSqm === null ? null : Math.round(q3PerSqm),
    iqrPricePerSqm: iqrPerSqm === null ? null : Math.round(iqrPerSqm),
    relativeIqrPercent,
    minPricePerSqm: Math.round(Math.min(...perSqm)),
    maxPricePerSqm: Math.round(Math.max(...perSqm)),
    grade,
    gradeLabel: gradeLabels[grade],
    gradeBasis:
      `n=${chosen.listings.length}` +
      (relativeIqrPercent === null
        ? ', fără interval intercuartilic (eșantion sub pragul de cuartile)'
        : `, dispersie relativă IQR/mediană ${formatPercent(relativeIqrPercent)}`) +
      `; praguri: ridicată n≥${GRADE_HIGH_MIN_SAMPLE} și ≤${GRADE_HIGH_MAX_RELATIVE_IQR_PERCENT}%, ` +
      `moderată n≥${GRADE_MEDIUM_MIN_SAMPLE} și ≤${GRADE_MEDIUM_MAX_RELATIVE_IQR_PERCENT}%`,
  }

  const confidenceBands: ValuationConfidenceBand[] = [
    {
      key: 'central',
      label: 'Bandă centrală',
      basis: useQuartiles ? 'interquartile' : 'min-max',
      coverageLabel: useQuartiles
        ? 'între cuartilele Q1–Q3 (mijlocul empiric al comparabilelor)'
        : 'întregul interval observat minim–maxim (eșantion prea mic pentru cuartile)',
      lowPricePerSqm: Math.round(lowPerSqm),
      highPricePerSqm: Math.round(highPerSqm),
      lowValue: Math.round(lowPerSqm * input.areaSqm),
      highValue: Math.round(highPerSqm * input.areaSqm),
    },
  ]
  let outerBandUnavailableReason: string | null = null
  if (perSqm.length >= MIN_OUTER_BAND_SAMPLE) {
    const p10 = quantile(perSqm, 0.1)
    const p90 = quantile(perSqm, 0.9)
    if (p10 !== null && p90 !== null) {
      confidenceBands.push({
        key: 'outer',
        label: 'Bandă extinsă',
        basis: 'percentile-10-90',
        coverageLabel:
          'între percentilele 10 și 90 ale comparabilelor (fără extremele eșantionului)',
        lowPricePerSqm: Math.round(p10),
        highPricePerSqm: Math.round(p90),
        lowValue: Math.round(p10 * input.areaSqm),
        highValue: Math.round(p90 * input.areaSqm),
      })
    } else {
      outerBandUnavailableReason =
        'Bandă extinsă neafișată: percentilele nu au putut fi calculate din eșantion.'
    }
  } else {
    outerBandUnavailableReason =
      `Bandă extinsă (percentile 10–90) neafișată: n=${perSqm.length} ` +
      `< ${MIN_OUTER_BAND_SAMPLE}, percentilele ar fi false precizii.`
  }

  // --- Phase 41: sensitivity table ------------------------------------
  // Every row is a subgroup of the same chosen sample; rows are shown,
  // never silently applied to the headline figure.
  const estimatedValue = Math.round(medianPerSqm * input.areaSqm)
  const recentCutoff =
    now.getTime() - RECENT_LISTING_WINDOW_DAYS * 24 * 60 * 60 * 1000
  interface SensitivitySubgroup {
    key: string
    dimension: string
    scenario: string
    listings: UsableListing[]
  }
  const subgroups: SensitivitySubgroup[] = [
    {
      key: 'zone-only',
      dimension: 'Zonă',
      scenario: `Doar anunțuri din ${input.zone} (toate tipurile)`,
      listings: chosen.listings.filter(
        (u) => normalizeZoneName(u.property.zone ?? '') === subjectZone,
      ),
    },
    {
      key: 'type-only',
      dimension: 'Tip',
      scenario: `Doar anunțuri de tip ${input.type} (toate zonele din eșantion)`,
      listings: chosen.listings.filter(
        (u) => normalizeValuationType(u.property.type) === subjectType,
      ),
    },
    {
      key: 'rooms-same',
      dimension: 'Camere',
      scenario: `Doar anunțuri cu ${input.rooms} ${input.rooms === 1 ? 'cameră' : 'camere'}`,
      listings: chosen.listings.filter((u) => u.property.rooms === input.rooms),
    },
    ...(input.rooms >= 1
      ? [
          {
            key: 'rooms-minus-one',
            dimension: 'Camere',
            scenario: `Doar anunțuri cu ${input.rooms - 1} ${input.rooms - 1 === 1 ? 'cameră' : 'camere'}`,
            listings: chosen.listings.filter(
              (u) => u.property.rooms === input.rooms - 1,
            ),
          },
        ]
      : []),
    {
      key: 'rooms-plus-one',
      dimension: 'Camere',
      scenario: `Doar anunțuri cu ${input.rooms + 1} camere`,
      listings: chosen.listings.filter((u) => u.property.rooms === input.rooms + 1),
    },
    {
      key: 'area-similar',
      dimension: 'Suprafață',
      scenario: 'Doar anunțuri cu suprafață similară (±30%)',
      listings: chosen.listings.filter(
        (u) =>
          u.property.areaSqm >= input.areaSqm * 0.7 &&
          u.property.areaSqm <= input.areaSqm * 1.3,
      ),
    },
    {
      key: 'area-smaller',
      dimension: 'Suprafață',
      scenario: 'Doar anunțuri mai mici (sub 70% din suprafață)',
      listings: chosen.listings.filter(
        (u) => u.property.areaSqm < input.areaSqm * 0.7,
      ),
    },
    {
      key: 'area-larger',
      dimension: 'Suprafață',
      scenario: 'Doar anunțuri mai mari (peste 130% din suprafață)',
      listings: chosen.listings.filter(
        (u) => u.property.areaSqm > input.areaSqm * 1.3,
      ),
    },
    {
      key: 'recent-listings',
      dimension: 'Recență',
      scenario: `Doar anunțuri create în ultimele ${RECENT_LISTING_WINDOW_DAYS} de zile (data din platformă)`,
      listings: chosen.listings.filter((u) => {
        const created = new Date(u.property.createdAt).getTime()
        return Number.isFinite(created) && created >= recentCutoff && created <= now.getTime()
      }),
    },
  ]

  const sensitivityTable: ValuationSensitivityRow[] = [
    {
      key: 'headline',
      dimension: 'Principal',
      scenario: `Toate comparabilele (${chosen.label})`,
      sample: chosen.listings.length,
      medianPricePerSqm: Math.round(medianPerSqm),
      impliedValue: estimatedValue,
      deltaValue: 0,
      deltaPercent: 0,
      isHeadline: true,
    },
  ]
  const seenMemberships = new Set<string>([
    chosen.listings.map((u) => u.property.id).sort().join('|'),
  ])
  for (const subgroup of subgroups) {
    if (subgroup.listings.length < MIN_VALUATION_SAMPLE) continue
    if (subgroup.listings.length === chosen.listings.length) continue
    const membership = subgroup.listings.map((u) => u.property.id).sort().join('|')
    if (seenMemberships.has(membership)) continue
    const subgroupMedian = median(subgroup.listings.map((u) => u.pricePerSqm))
    if (subgroupMedian === null) continue
    seenMemberships.add(membership)
    const impliedValue = Math.round(subgroupMedian * input.areaSqm)
    sensitivityTable.push({
      key: subgroup.key,
      dimension: subgroup.dimension,
      scenario: subgroup.scenario,
      sample: subgroup.listings.length,
      medianPricePerSqm: Math.round(subgroupMedian),
      impliedValue,
      deltaValue: impliedValue - estimatedValue,
      deltaPercent:
        estimatedValue > 0
          ? Math.round(((impliedValue - estimatedValue) / estimatedValue) * 1000) / 10
          : null,
      isHeadline: false,
    })
  }

  // Legacy two-line view, derived from the table so the two never drift.
  const sensitivity: ValuationSensitivityLine[] = sensitivityTable
    .filter((row) => row.key === 'rooms-same' || row.key === 'area-similar')
    .map((row) => ({
      label: row.scenario,
      sample: row.sample,
      medianPricePerSqm: row.medianPricePerSqm,
      impliedValue: row.impliedValue,
    }))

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
    estimatedValue,
    rangeLow: Math.round(lowPerSqm * input.areaSqm),
    rangeHigh: Math.round(highPerSqm * input.areaSqm),
    rangeBasis: useQuartiles ? 'interquartile' : 'min-max',
    comparables,
    sensitivity,
    dispersion,
    confidenceBands,
    outerBandUnavailableReason,
    sensitivityTable,
    unquantifiedFactors: unquantifiedFactors(input),
    newestComparableAt: createdTimes.length
      ? new Date(Math.max(...createdTimes)).toISOString()
      : null,
  }
}
