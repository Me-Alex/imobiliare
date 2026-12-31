import { ENERGY_CLASSES, type EnergyClass } from './trust-fields'
import { median, MIN_MEDIAN_SAMPLE, normalizeZoneName, transactionKind } from './zone-evidence'

/**
 * Energy / cost transparency (Phase 66): platform- and zone-level
 * aggregates computed ONLY from the declared Phase 5 trust fields
 * (energy class, energy certificate number/expiry, monthly costs,
 * commission). Nothing is imputed, estimated or inferred from the
 * description text, and no energy-cost saving or benchmark is claimed.
 *
 * Honesty rules:
 * - Every figure carries its n= and its coverage denominator; unknown /
 *   missing values are counted and shown, never treated as 0 or filled in.
 * - Declared is not verified: verification is per listing
 *   (`trustVerificationStatus = 'VERIFIED'` plus a `verifiedAt` date,
 *   admin-set in Phase 5), so verified counts are reported as their own
 *   line, never merged into the declared figures as if each field had
 *   been individually checked.
 * - Medians and percentage shares are hidden below MIN_MEDIAN_SAMPLE
 *   (n<3); the underlying counts (the n= itself) stay visible.
 * - Monthly costs and fixed commissions are grouped per declared
 *   currency and never mixed or converted; a declared amount without a
 *   currency is counted separately and enters no median.
 * - An expired energy certificate is counted as expired, never as
 *   valid; a missing or unparseable expiry date is unknown/invalid,
 *   not assumed valid.
 * - Demo and unpublished listings never enter a figure and are counted.
 */

/** Bounded catalogue scan for the transparency page (stated in the UI). */
export const ENERGY_COST_CATALOGUE_LIMIT = 500

/** Explicit listing shape this module reads (never another row's typeof). */
export interface EnergyCostListingRow {
  id: string
  zone: string
  transaction: string
  status?: string
  isDemo?: boolean
  /** Declared energy class (Phase 5); null/absent = not declared. */
  energyClass?: string | null
  energyCertificateNumber?: string | null
  /** ISO date the declared certificate expires; null/absent = unknown. */
  energyCertificateExpiresAt?: string | null
  /** Declared monthly costs (întreținere + utilități); 0 is a declared answer. */
  monthlyCosts?: number | null
  monthlyCostsCurrency?: string | null
  commissionType?: string | null
  commissionPercent?: number | null
  commissionAmount?: number | null
  commissionCurrency?: string | null
  /** Per-listing admin verification (Phase 5), not per-field. */
  trustVerificationStatus?: string | null
  verifiedAt?: string | null
}

/** Coverage of one declared field against its denominator. */
export interface CoverageFigure {
  /** Listings with a usable declared value (n=). */
  declared: number
  /** Denominator the declared count is measured against. */
  denominator: number
  /** Denominator minus declared: missing, invalid or unusable. */
  unknown: number
  /** Declared share in percent; null when denominator < MIN_MEDIAN_SAMPLE. */
  declaredSharePercent: number | null
}

export interface CurrencyMedianFigure {
  currency: string
  /** Declared amounts in this currency (n=). */
  sample: number
  /** Median declared amount; null below the sample floor. */
  medianAmount: number | null
  sufficient: boolean
}

export interface EnergyClassCount {
  energyClass: EnergyClass
  count: number
  /** Share of declared classes in percent; null when declared < floor. */
  sharePercent: number | null
}

export interface EnergyCostZoneRow {
  zone: string
  /** Eligible (published, non-demo) listings in the zone: the denominator. */
  eligible: number
  energy: CoverageFigure
  monthlyCosts: CoverageFigure
  commission: CoverageFigure
  /** Listings verified administratively (per listing, Phase 5). */
  verified: number
}

export interface EnergyCostTransparencyResult {
  /** Eligible published non-demo listings: the platform denominator. */
  eligible: number
  excludedDemo: number
  excludedUnpublished: number
  /** Eligible listings by transaction kind (denominators for context). */
  byTransaction: { sale: number; rent: number; other: number }
  energy: CoverageFigure & {
    /** Declared classes A–G, in class order (zero counts included). */
    distribution: EnergyClassCount[]
    /** Non-empty class values outside A–G, excluded from the distribution. */
    invalidClass: number
    /** Energy-declared listings that are also verified administratively. */
    verifiedAmongDeclared: number
  }
  certificate: {
    /** Eligible listings declaring a certificate number. */
    numberDeclared: number
    /** Eligible listings declaring an expiry date (parseable or not). */
    expiryDeclared: number
    /** Declared expiry dates in the past: expired, never counted valid. */
    expired: number
    /** Declared expiry dates today or later. */
    notYetExpired: number
    /** Declared expiry values that do not parse as a date. */
    invalidExpiry: number
    /** Eligible listings with no expiry date declared. */
    expiryUnknown: number
    /** Certificate number declared but no energy class declared. */
    numberWithoutClass: number
  }
  monthlyCosts: CoverageFigure & {
    /** Median declared monthly costs per currency, never mixed/converted. */
    byCurrency: CurrencyMedianFigure[]
    /** Declared amounts with no currency: counted, in no median. */
    missingCurrency: number
    /** Declared values that are negative or non-finite: counted, excluded. */
    invalidAmount: number
    verifiedAmongDeclared: number
  }
  commission: CoverageFigure & {
    none: number
    percent: { sample: number; medianPercent: number | null; sufficient: boolean }
    fixedByCurrency: CurrencyMedianFigure[]
    /** Fixed amounts with no currency: counted, in no median. */
    fixedMissingCurrency: number
    /** Type declared but its value missing/invalid (part of unknown). */
    invalidDeclared: number
  }
  verification: {
    /** Eligible listings verified administratively (status + date). */
    verified: number
    /** Eligible listings not verified (unverified, rejected or unknown). */
    notVerified: number
  }
  zones: EnergyCostZoneRow[]
  /** Eligible listings with no zone recorded (in platform, in no zone row). */
  withoutZone: number
}

function coverage(declared: number, denominator: number): CoverageFigure {
  return {
    declared,
    denominator,
    unknown: denominator - declared,
    declaredSharePercent:
      denominator >= MIN_MEDIAN_SAMPLE ? (declared / denominator) * 100 : null,
  }
}

function currencyMedians(valuesByCurrency: Map<string, number[]>): CurrencyMedianFigure[] {
  return [...valuesByCurrency.entries()]
    .map(([currency, values]) => {
      const sufficient = values.length >= MIN_MEDIAN_SAMPLE
      return {
        currency,
        sample: values.length,
        medianAmount: sufficient ? median(values) : null,
        sufficient,
      }
    })
    .sort((a, b) => b.sample - a.sample || a.currency.localeCompare(b.currency, 'ro-RO'))
}

function isVerified(row: EnergyCostListingRow): boolean {
  return row.trustVerificationStatus === 'VERIFIED' && Boolean(row.verifiedAt?.trim())
}

function validEnergyClass(value: string | null | undefined): EnergyClass | null {
  const normalized = value?.trim().toUpperCase()
  return normalized && (ENERGY_CLASSES as readonly string[]).includes(normalized)
    ? (normalized as EnergyClass)
    : null
}

/** Usable declared commission: NONE, a positive percent, or a positive fixed sum. */
function commissionKind(row: EnergyCostListingRow): 'NONE' | 'PERCENT' | 'FIXED' | 'invalid' | 'unknown' {
  const type = row.commissionType?.trim().toUpperCase()
  if (!type) return 'unknown'
  if (type === 'NONE') return 'NONE'
  if (type === 'PERCENT') {
    return row.commissionPercent !== null
      && row.commissionPercent !== undefined
      && Number.isFinite(row.commissionPercent)
      && row.commissionPercent > 0
      ? 'PERCENT'
      : 'invalid'
  }
  if (type === 'FIXED') {
    return row.commissionAmount !== null
      && row.commissionAmount !== undefined
      && Number.isFinite(row.commissionAmount)
      && row.commissionAmount > 0
      ? 'FIXED'
      : 'invalid'
  }
  return 'invalid'
}

interface ZoneAccumulator {
  eligible: number
  energyDeclared: number
  monthlyDeclared: number
  commissionDeclared: number
  verified: number
}

export function computeEnergyCostTransparency(
  listings: EnergyCostListingRow[],
  now: Date = new Date(),
): EnergyCostTransparencyResult {
  const eligible: EnergyCostListingRow[] = []
  let excludedDemo = 0
  let excludedUnpublished = 0
  for (const listing of listings) {
    if (listing.isDemo) {
      excludedDemo += 1
      continue
    }
    if (listing.status !== undefined && listing.status !== 'PUBLISHED') {
      excludedUnpublished += 1
      continue
    }
    eligible.push(listing)
  }

  const today = now.toISOString().slice(0, 10)
  const byTransaction = { sale: 0, rent: 0, other: 0 }
  const classCounts = new Map<EnergyClass, number>(ENERGY_CLASSES.map((c) => [c, 0]))
  let energyDeclared = 0
  let invalidClass = 0
  let energyVerified = 0
  let certNumberDeclared = 0
  let certExpiryDeclared = 0
  let certExpired = 0
  let certNotYetExpired = 0
  let certInvalidExpiry = 0
  let certNumberWithoutClass = 0
  let monthlyDeclared = 0
  let monthlyMissingCurrency = 0
  let monthlyInvalidAmount = 0
  let monthlyVerified = 0
  const monthlyByCurrency = new Map<string, number[]>()
  let commissionDeclared = 0
  let commissionNone = 0
  let commissionInvalid = 0
  let commissionFixedMissingCurrency = 0
  const commissionPercents: number[] = []
  const commissionFixedByCurrency = new Map<string, number[]>()
  let verified = 0
  let withoutZone = 0
  const zoneAccumulators = new Map<string, ZoneAccumulator>()
  const zoneSpellings = new Map<string, Map<string, number>>()

  for (const listing of eligible) {
    byTransaction[transactionKind(listing.transaction)] += 1
    const listingVerified = isVerified(listing)
    if (listingVerified) verified += 1

    const energyClass = validEnergyClass(listing.energyClass)
    if (energyClass) {
      energyDeclared += 1
      classCounts.set(energyClass, (classCounts.get(energyClass) ?? 0) + 1)
      if (listingVerified) energyVerified += 1
    } else if (listing.energyClass?.trim()) {
      invalidClass += 1
    }

    if (listing.energyCertificateNumber?.trim()) {
      certNumberDeclared += 1
      if (!energyClass) certNumberWithoutClass += 1
    }
    const expiry = listing.energyCertificateExpiresAt?.trim()
    if (expiry) {
      certExpiryDeclared += 1
      const expiryDate = expiry.slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate) || Number.isNaN(Date.parse(expiryDate))) {
        certInvalidExpiry += 1
      } else if (expiryDate < today) {
        certExpired += 1
      } else {
        certNotYetExpired += 1
      }
    }

    let monthlyUsable = false
    if (listing.monthlyCosts !== null && listing.monthlyCosts !== undefined) {
      if (!Number.isFinite(listing.monthlyCosts) || listing.monthlyCosts < 0) {
        monthlyInvalidAmount += 1
      } else {
        monthlyUsable = true
        monthlyDeclared += 1
        if (listingVerified) monthlyVerified += 1
        const currency = listing.monthlyCostsCurrency?.trim().toUpperCase()
        if (!currency) {
          monthlyMissingCurrency += 1
        } else {
          const values = monthlyByCurrency.get(currency) ?? []
          values.push(listing.monthlyCosts)
          monthlyByCurrency.set(currency, values)
        }
      }
    }

    const kind = commissionKind(listing)
    if (kind === 'invalid') commissionInvalid += 1
    if (kind !== 'unknown' && kind !== 'invalid') {
      commissionDeclared += 1
      if (kind === 'NONE') commissionNone += 1
      if (kind === 'PERCENT' && listing.commissionPercent != null) {
        commissionPercents.push(listing.commissionPercent)
      }
      if (kind === 'FIXED' && listing.commissionAmount != null) {
        const currency = listing.commissionCurrency?.trim().toUpperCase()
        if (!currency) {
          commissionFixedMissingCurrency += 1
        } else {
          const values = commissionFixedByCurrency.get(currency) ?? []
          values.push(listing.commissionAmount)
          commissionFixedByCurrency.set(currency, values)
        }
      }
    }

    const zone = listing.zone?.trim() ?? ''
    if (!zone) {
      withoutZone += 1
    } else {
      const key = normalizeZoneName(zone)
      const spellings = zoneSpellings.get(key) ?? new Map<string, number>()
      spellings.set(zone, (spellings.get(zone) ?? 0) + 1)
      zoneSpellings.set(key, spellings)
      const acc = zoneAccumulators.get(key) ?? {
        eligible: 0,
        energyDeclared: 0,
        monthlyDeclared: 0,
        commissionDeclared: 0,
        verified: 0,
      }
      acc.eligible += 1
      if (energyClass) acc.energyDeclared += 1
      if (monthlyUsable) acc.monthlyDeclared += 1
      if (kind !== 'unknown' && kind !== 'invalid') acc.commissionDeclared += 1
      if (listingVerified) acc.verified += 1
      zoneAccumulators.set(key, acc)
    }
  }

  const denominator = eligible.length
  const percentSufficient = commissionPercents.length >= MIN_MEDIAN_SAMPLE
  const zones: EnergyCostZoneRow[] = [...zoneAccumulators.entries()]
    .map(([key, acc]) => {
      const spellings = zoneSpellings.get(key)
      const zone = spellings
        ? ([...spellings.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? key)
        : key
      return {
        zone,
        eligible: acc.eligible,
        energy: coverage(acc.energyDeclared, acc.eligible),
        monthlyCosts: coverage(acc.monthlyDeclared, acc.eligible),
        commission: coverage(acc.commissionDeclared, acc.eligible),
        verified: acc.verified,
      }
    })
    .sort((a, b) => b.eligible - a.eligible || a.zone.localeCompare(b.zone, 'ro-RO'))

  return {
    eligible: denominator,
    excludedDemo,
    excludedUnpublished,
    byTransaction,
    energy: {
      ...coverage(energyDeclared, denominator),
      distribution: ENERGY_CLASSES.map((energyClass) => {
        const count = classCounts.get(energyClass) ?? 0
        return {
          energyClass,
          count,
          sharePercent:
            energyDeclared >= MIN_MEDIAN_SAMPLE ? (count / energyDeclared) * 100 : null,
        }
      }),
      invalidClass,
      verifiedAmongDeclared: energyVerified,
    },
    certificate: {
      numberDeclared: certNumberDeclared,
      expiryDeclared: certExpiryDeclared,
      expired: certExpired,
      notYetExpired: certNotYetExpired,
      invalidExpiry: certInvalidExpiry,
      expiryUnknown: denominator - certExpiryDeclared,
      numberWithoutClass: certNumberWithoutClass,
    },
    monthlyCosts: {
      ...coverage(monthlyDeclared, denominator),
      byCurrency: currencyMedians(monthlyByCurrency),
      missingCurrency: monthlyMissingCurrency,
      invalidAmount: monthlyInvalidAmount,
      verifiedAmongDeclared: monthlyVerified,
    },
    commission: {
      ...coverage(commissionDeclared, denominator),
      none: commissionNone,
      percent: {
        sample: commissionPercents.length,
        medianPercent: percentSufficient ? median(commissionPercents) : null,
        sufficient: percentSufficient,
      },
      fixedByCurrency: currencyMedians(commissionFixedByCurrency),
      fixedMissingCurrency: commissionFixedMissingCurrency,
      invalidDeclared: commissionInvalid,
    },
    verification: { verified, notVerified: denominator - verified },
    zones,
    withoutZone,
  }
}
