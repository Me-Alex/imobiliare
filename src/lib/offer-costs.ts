import { mortgageEstimate, type MortgageEstimate } from './listing-trust'
import type { Property } from './types'
import { MIN_MEDIAN_SAMPLE } from './zone-evidence'

/**
 * Offer & total-acquisition-cost model (Phase 9 slice 1).
 *
 * Honesty rules, same as listing-trust.ts:
 * - No invented defaults for fees. Notary, land-book (carte funciară),
 *   ANEVAR evaluation, bank fees, insurance and commission start empty
 *   ("unknown") unless the listing declares them or the user types a
 *   figure from a real quote. Empty is never treated as 0 in a total:
 *   totals that miss inputs are labelled partial and list what is missing.
 * - The only prefilled numbers anywhere in the UI are the mortgage
 *   example inputs (down-payment %, years, rate), labelled as examples
 *   to replace with the bank's offer — mirroring AffordabilityBlock.
 * - "Noua Casă" (formerly Prima Casă) is general information only: a
 *   state-guaranteed loan concept. This module encodes no caps, rates,
 *   guarantee percentages or eligibility rules, because those are set
 *   by the programme/bank and change; the UI says to verify there.
 * - Currency mismatches are never converted (no invented FX rate):
 *   a RON-declared cost on an EUR listing stays unknown in this model.
 */

export type OfferProgram = 'standard' | 'noua-casa'

export interface OfferCostsInput {
  /** Asking price from the listing (or typed by the user). Null = unknown. */
  askingPrice: number | null
  /** The offer being modelled. Null = model the asking price. */
  offerPrice: number | null
  areaSqm: number | null
  currency: string
  /**
   * Buyer commission, one of the two forms. Both filled is a conflict
   * (reported, treated as unknown) rather than a silent precedence rule.
   * `commissionDeclaredZero` covers a listing that declares "fără
   * comision" or a seller-paid commission: known 0, not unknown.
   */
  commissionPercent: number | null
  commissionFixed: number | null
  commissionDeclaredZero: boolean
  /** One-off acquisition costs, user-entered from quotes. Null = unknown. */
  notary: number | null
  landBook: number | null
  evaluation: number | null
  bankFees: number | null
  insuranceUpfront: number | null
  otherUpfront: number | null
  /** Mortgage example inputs (labelled as examples in the UI). */
  downPaymentPercent: number | null
  loanYears: number | null
  annualRatePercent: number | null
  /** Monthly ownership costs. Null = unknown, listed as such. */
  monthlyCosts: number | null
  insuranceMonthly: number | null
  otherMonthly: number | null
  program: OfferProgram
}

export const EMPTY_OFFER_INPUT: OfferCostsInput = {
  askingPrice: null,
  offerPrice: null,
  areaSqm: null,
  currency: 'EUR',
  commissionPercent: null,
  commissionFixed: null,
  commissionDeclaredZero: false,
  notary: null,
  landBook: null,
  evaluation: null,
  bankFees: null,
  insuranceUpfront: null,
  otherUpfront: null,
  downPaymentPercent: null,
  loanYears: null,
  annualRatePercent: null,
  monthlyCosts: null,
  insuranceMonthly: null,
  otherMonthly: null,
  program: 'standard',
}

export type CostLineKey =
  | 'pret'
  | 'comision'
  | 'notar'
  | 'carte-funciara'
  | 'evaluare'
  | 'banca'
  | 'asigurari'
  | 'alte-costuri'

export interface CostLine {
  key: CostLineKey
  label: string
  /** Null = unknown; never silently 0. */
  amount: number | null
}

export const UPFRONT_LABELS: Record<Exclude<CostLineKey, 'pret'>, string> = {
  comision: 'Comision de intermediere (partea cumpărătorului)',
  notar: 'Taxe notariale',
  'carte-funciara': 'Intabulare / carte funciară',
  evaluare: 'Evaluare imobiliară (evaluator autorizat ANEVAR)',
  banca: 'Comisioane bancare de acordare',
  asigurari: 'Asigurări plătite la început (PAD / facultativă)',
  'alte-costuri': 'Alte costuri de achiziție',
}

function saneAmount(value: number | null): number | null {
  return value !== null && Number.isFinite(value) && value >= 0 ? value : null
}

/** Effective price being modelled: the offer, else the asking price. */
export function effectivePrice(input: OfferCostsInput): number | null {
  const offer = saneAmount(input.offerPrice)
  if (offer !== null && offer > 0) return offer
  const asking = saneAmount(input.askingPrice)
  return asking !== null && asking > 0 ? asking : null
}

export interface CommissionResult {
  amount: number | null
  /** Both percent and fixed were filled — ambiguous, so unknown. */
  conflict: boolean
}

export function commissionAmount(input: OfferCostsInput): CommissionResult {
  const percent = saneAmount(input.commissionPercent)
  const fixed = saneAmount(input.commissionFixed)
  if (percent !== null && fixed !== null) return { amount: null, conflict: true }
  if (fixed !== null) return { amount: fixed, conflict: false }
  if (percent !== null) {
    const price = effectivePrice(input)
    return { amount: price === null ? null : (price * percent) / 100, conflict: false }
  }
  if (input.commissionDeclaredZero) return { amount: 0, conflict: false }
  return { amount: null, conflict: false }
}

export interface AcquisitionSummary {
  lines: CostLine[]
  /** Sum of the known lines only. */
  knownTotal: number | null
  /** True when at least one line is unknown — the total is a floor. */
  isPartial: boolean
  unknownLabels: string[]
  commissionConflict: boolean
  mortgage: MortgageEstimate | null
  /**
   * Cash needed at signing from known figures: down payment + known
   * one-off costs (excluding the price itself, which the loan covers
   * beyond the down payment). Partial under the same rule.
   */
  knownCashToClose: number | null
  cashIsPartial: boolean
}

export function computeAcquisition(input: OfferCostsInput): AcquisitionSummary {
  const price = effectivePrice(input)
  const commission = commissionAmount(input)
  const lines: CostLine[] = [
    { key: 'pret', label: input.offerPrice !== null ? 'Prețul ofertei' : 'Prețul cerut', amount: price },
    { key: 'comision', label: UPFRONT_LABELS.comision, amount: commission.amount },
    { key: 'notar', label: UPFRONT_LABELS.notar, amount: saneAmount(input.notary) },
    { key: 'carte-funciara', label: UPFRONT_LABELS['carte-funciara'], amount: saneAmount(input.landBook) },
    { key: 'evaluare', label: UPFRONT_LABELS.evaluare, amount: saneAmount(input.evaluation) },
    { key: 'banca', label: UPFRONT_LABELS.banca, amount: saneAmount(input.bankFees) },
    { key: 'asigurari', label: UPFRONT_LABELS.asigurari, amount: saneAmount(input.insuranceUpfront) },
    { key: 'alte-costuri', label: UPFRONT_LABELS['alte-costuri'], amount: saneAmount(input.otherUpfront) },
  ]
  const known = lines.filter((l) => l.amount !== null)
  const unknownLabels = lines.filter((l) => l.amount === null).map((l) => l.label)
  const knownTotal = known.length > 0 ? known.reduce((sum, l) => sum + (l.amount ?? 0), 0) : null

  const mortgage =
    price !== null &&
    input.downPaymentPercent !== null &&
    input.loanYears !== null &&
    input.annualRatePercent !== null
      ? mortgageEstimate({
          price,
          downPaymentPercent: input.downPaymentPercent,
          years: input.loanYears,
          annualRatePercent: input.annualRatePercent,
        })
      : null

  const knownFees = lines
    .filter((l) => l.key !== 'pret' && l.amount !== null)
    .reduce((sum, l) => sum + (l.amount ?? 0), 0)
  const feesPartial = lines.some((l) => l.key !== 'pret' && l.amount === null)
  const knownCashToClose = mortgage ? mortgage.downPayment + knownFees : null

  return {
    lines,
    knownTotal,
    isPartial: unknownLabels.length > 0,
    unknownLabels,
    commissionConflict: commission.conflict,
    mortgage,
    knownCashToClose,
    cashIsPartial: feesPartial,
  }
}

export interface MonthlyOwnership {
  mortgagePayment: number | null
  knownMonthlyCosts: number
  /** Mortgage + known monthly costs; null without a mortgage estimate. */
  knownTotal: number | null
  isPartial: boolean
  unknownLabels: string[]
}

export const MONTHLY_LABELS = {
  monthlyCosts: 'Întreținere + utilități',
  insuranceMonthly: 'Asigurare lunară (PAD / facultativă)',
  otherMonthly: 'Alte costuri lunare',
} as const

export function computeMonthlyOwnership(
  input: OfferCostsInput,
  mortgage: MortgageEstimate | null,
): MonthlyOwnership {
  const entries: Array<[string, number | null]> = [
    [MONTHLY_LABELS.monthlyCosts, saneAmount(input.monthlyCosts)],
    [MONTHLY_LABELS.insuranceMonthly, saneAmount(input.insuranceMonthly)],
    [MONTHLY_LABELS.otherMonthly, saneAmount(input.otherMonthly)],
  ]
  const unknownLabels = entries.filter(([, v]) => v === null).map(([label]) => label)
  const knownMonthlyCosts = entries.reduce((sum, [, v]) => sum + (v ?? 0), 0)
  const mortgagePayment = mortgage ? mortgage.monthlyPayment : null
  return {
    mortgagePayment,
    knownMonthlyCosts,
    knownTotal: mortgagePayment === null ? null : mortgagePayment + knownMonthlyCosts,
    isPartial: unknownLabels.length > 0 || mortgagePayment === null,
    unknownLabels,
  }
}

export interface ZoneMedianInput {
  medianPricePerSqm: number | null
  /** Real (non-demo) sale listings behind the median. */
  sample: number
}

export interface OfferScenario {
  key: string
  label: string
  price: number
  deltaVsAskingPercent: number | null
  pricePerSqm: number | null
  deltaVsMedianPercent: number | null
}

export interface OfferScenarios {
  scenarios: OfferScenario[]
  /** Median usable for comparison (sample >= MIN_MEDIAN_SAMPLE). */
  medianUsable: boolean
  medianPricePerSqm: number | null
  sample: number
  /** Price implied by the zone median for this area, when computable. */
  medianImpliedPrice: number | null
}

/**
 * Illustrative scenarios the user can compare: asking price, two
 * user-facing discount steps, their own offer (when different), and the
 * zone-median-implied price. The discount steps are arithmetic
 * scenarios, not market claims, and are labelled as such in the UI.
 * The median is only used with a credible sample (demo excluded by the
 * caller via computeZoneEvidence); otherwise the state is "insufficient"
 * with n shown, never a fabricated comparison.
 */
export const SCENARIO_DISCOUNTS = [5, 10] as const

export function computeOfferScenarios(
  input: OfferCostsInput,
  median: ZoneMedianInput,
): OfferScenarios {
  const asking = saneAmount(input.askingPrice)
  const area = saneAmount(input.areaSqm)
  const medianUsable =
    median.medianPricePerSqm !== null &&
    median.medianPricePerSqm > 0 &&
    median.sample >= MIN_MEDIAN_SAMPLE &&
    input.currency === 'EUR'
  const medianPerSqm = medianUsable ? median.medianPricePerSqm : null
  const medianImpliedPrice =
    medianPerSqm !== null && area !== null && area > 0 ? medianPerSqm * area : null

  const build = (key: string, label: string, price: number): OfferScenario => {
    const perSqm = area !== null && area > 0 ? price / area : null
    return {
      key,
      label,
      price,
      deltaVsAskingPercent:
        asking !== null && asking > 0 ? ((price - asking) / asking) * 100 : null,
      pricePerSqm: perSqm,
      deltaVsMedianPercent:
        perSqm !== null && medianPerSqm !== null
          ? ((perSqm - medianPerSqm) / medianPerSqm) * 100
          : null,
    }
  }

  const scenarios: OfferScenario[] = []
  if (asking !== null && asking > 0) {
    scenarios.push(build('cerut', 'Prețul cerut', asking))
    for (const discount of SCENARIO_DISCOUNTS) {
      scenarios.push(
        build(`minus-${discount}`, `Scenariu −${discount}% față de prețul cerut`, asking * (1 - discount / 100)),
      )
    }
  }
  const offer = saneAmount(input.offerPrice)
  if (offer !== null && offer > 0 && offer !== asking) {
    scenarios.push(build('oferta-ta', 'Oferta ta', offer))
  }
  if (medianImpliedPrice !== null) {
    scenarios.push(build('mediana-zonei', 'Preț la mediana zonei (€/m² × suprafață)', medianImpliedPrice))
  }
  return { scenarios, medianUsable, medianPricePerSqm: medianPerSqm, sample: median.sample, medianImpliedPrice }
}

/**
 * Initial input from a listing's declared trust fields. Only declared
 * values are carried over; everything else stays unknown. A seller-paid
 * or "fără comision" declaration is a known buyer cost of 0; a shared
 * commission has an unknown buyer share, so it stays unknown. Fixed
 * amounts in another currency stay unknown (no invented FX conversion).
 * Demo listings declare nothing.
 */
export function offerInputFromProperty(property: Property): OfferCostsInput {
  const base: OfferCostsInput = {
    ...EMPTY_OFFER_INPUT,
    askingPrice: property.price > 0 ? property.price : null,
    areaSqm: property.areaSqm > 0 ? property.areaSqm : null,
    currency: property.currency || 'EUR',
  }
  if (property.isDemo) return base

  if (property.commissionType === 'NONE' || property.commissionPayer === 'SELLER') {
    base.commissionDeclaredZero = true
  } else if (property.commissionPayer !== 'SHARED') {
    if (property.commissionType === 'PERCENT' && property.commissionPercent != null) {
      base.commissionPercent = property.commissionPercent
    } else if (
      property.commissionType === 'FIXED' &&
      property.commissionAmount != null &&
      (property.commissionCurrency ?? property.currency) === base.currency
    ) {
      base.commissionFixed = property.commissionAmount
    }
  }

  if (
    property.monthlyCosts != null &&
    (property.monthlyCostsCurrency ?? property.currency) === base.currency
  ) {
    base.monthlyCosts = property.monthlyCosts
  }
  return base
}

/**
 * Shareable URL state with Romanian params, consistent with the catalog
 * (catalog-url.ts) and the existing calculator link (pret/avans/ani/
 * dobanda). Unknown inputs are omitted, never serialized as 0.
 */
const PARAMS = {
  askingPrice: 'pret',
  offerPrice: 'oferta',
  areaSqm: 'suprafata',
  commissionPercent: 'comision-procent',
  commissionFixed: 'comision-fix',
  notary: 'notar',
  landBook: 'carte-funciara',
  evaluation: 'evaluare',
  bankFees: 'banca',
  insuranceUpfront: 'asigurari',
  otherUpfront: 'alte-costuri',
  downPaymentPercent: 'avans',
  loanYears: 'ani',
  annualRatePercent: 'dobanda',
  monthlyCosts: 'costuri-lunare',
  insuranceMonthly: 'asigurare-lunara',
  otherMonthly: 'alte-lunare',
} as const

type NumericKey = keyof typeof PARAMS

const RANGES: Record<NumericKey, { min: number; max: number }> = {
  askingPrice: { min: 0, max: 100_000_000 },
  offerPrice: { min: 0, max: 100_000_000 },
  areaSqm: { min: 0, max: 100_000 },
  commissionPercent: { min: 0, max: 100 },
  commissionFixed: { min: 0, max: 10_000_000 },
  notary: { min: 0, max: 10_000_000 },
  landBook: { min: 0, max: 10_000_000 },
  evaluation: { min: 0, max: 10_000_000 },
  bankFees: { min: 0, max: 10_000_000 },
  insuranceUpfront: { min: 0, max: 10_000_000 },
  otherUpfront: { min: 0, max: 10_000_000 },
  downPaymentPercent: { min: 0, max: 90 },
  loanYears: { min: 1, max: 35 },
  annualRatePercent: { min: 0, max: 30 },
  monthlyCosts: { min: 0, max: 1_000_000 },
  insuranceMonthly: { min: 0, max: 1_000_000 },
  otherMonthly: { min: 0, max: 1_000_000 },
}

function parseParamNumber(raw: string | null, key: NumericKey): number | null {
  if (raw === null || raw.trim() === '') return null
  const value = Number(raw.replace(',', '.'))
  if (!Number.isFinite(value)) return null
  const { min, max } = RANGES[key]
  if (value < min || value > max) return null
  return key === 'loanYears' ? Math.round(value) : value
}

export function parseOfferParams(params: URLSearchParams): Partial<OfferCostsInput> {
  const parsed: Partial<OfferCostsInput> = {}
  for (const key of Object.keys(PARAMS) as NumericKey[]) {
    const value = parseParamNumber(params.get(PARAMS[key]), key)
    if (value !== null) parsed[key] = value
  }
  if (params.get('program') === 'noua-casa') parsed.program = 'noua-casa'
  if (params.get('fara-comision') === '1') parsed.commissionDeclaredZero = true
  const currency = params.get('moneda')
  if (currency === 'EUR' || currency === 'RON') parsed.currency = currency
  return parsed
}

export function serializeOfferParams(input: OfferCostsInput): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of Object.keys(PARAMS) as NumericKey[]) {
    const value = saneAmount(input[key])
    if (value !== null) params.set(PARAMS[key], String(value))
  }
  if (input.program === 'noua-casa') params.set('program', 'noua-casa')
  if (input.commissionDeclaredZero && input.commissionPercent === null && input.commissionFixed === null) {
    params.set('fara-comision', '1')
  }
  if (input.currency !== 'EUR') params.set('moneda', input.currency)
  return params
}

export function buildOfferCalculatorUrl(input: OfferCostsInput): string {
  const query = serializeOfferParams(input).toString()
  return query ? `/calculator-ipotecar?${query}` : '/calculator-ipotecar'
}
