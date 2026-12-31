import {
  computeAcquisition,
  computeMonthlyOwnership,
  effectivePrice,
  EMPTY_OFFER_INPUT,
  parseOfferParams,
  serializeOfferParams,
  type AcquisitionSummary,
  type MonthlyOwnership,
  type OfferCostsInput,
} from './offer-costs'
import {
  computePrequal,
  EMPTY_PREQUAL_INPUT,
  parsePrequalParams,
  serializePrequalParams,
  type PrequalInput,
  type PrequalResult,
} from './prequalification'
import { formatPrice } from './utils'

/**
 * Buyer plan (Phase 92): ONE saved plan combining the existing budget /
 * prequalification arithmetic (Phase 15) with the offer & total-cost
 * model (Phase 9) and monthly ownership costs. No new math of its own
 * beyond cross-checks between the two existing results.
 *
 * Honesty rules, inherited from both modules:
 * - Bank-agnostic planning, NOT a pre-approval; threshold/rate/term are
 *   user-edited examples, never bank criteria or current pricing.
 * - Empty fields are unknown, never 0. Every total that misses inputs
 *   is labelled partial and lists what is missing; a surplus is only
 *   claimable when the cash-to-close side is complete, while a
 *   shortfall against known costs is stated as "at least".
 * - One shared currency for the whole plan; nothing is converted.
 * - Saving is explicit and browser-local only (same pattern as the
 *   Phase 15 saved prequal plan): income figures never leave the
 *   device, so no database table/migration is needed for this.
 */

export const BUYER_PLAN_DISCLAIMER =
  'Plan orientativ, independent de orice bancă: nu este o preaprobare și nu promite eligibilitatea. Pragul de îndatorare, dobânda și perioada sunt exemple editabile, nu criterii bancare. Costurile lăsate goale sunt necunoscute, nu zero — totalurile care le exclud sunt parțiale și sunt marcate ca atare. Planul salvat rămâne doar în browserul acestui dispozitiv.'

export interface BuyerPlanInput {
  currency: 'EUR' | 'RON'
  // Budget / prequalification side (Phase 15 inputs).
  monthlyIncome: number | null
  monthlyDebts: number | null
  /** Cash available upfront (down payment + fees must come from this). */
  cashAvailable: number | null
  thresholdPercent: number | null
  // Offer / acquisition side (Phase 9 inputs).
  askingPrice: number | null
  offerPrice: number | null
  areaSqm: number | null
  commissionPercent: number | null
  commissionFixed: number | null
  commissionDeclaredZero: boolean
  notary: number | null
  landBook: number | null
  evaluation: number | null
  bankFees: number | null
  insuranceUpfront: number | null
  otherUpfront: number | null
  downPaymentPercent: number | null
  // Shared example loan terms (one rate/term for both sides).
  loanYears: number | null
  annualRatePercent: number | null
  // Monthly ownership side.
  monthlyCosts: number | null
  insuranceMonthly: number | null
  otherMonthly: number | null
}

export const EMPTY_BUYER_PLAN: BuyerPlanInput = {
  currency: 'EUR',
  monthlyIncome: null,
  monthlyDebts: null,
  cashAvailable: null,
  thresholdPercent: EMPTY_PREQUAL_INPUT.thresholdPercent,
  askingPrice: null,
  offerPrice: null,
  areaSqm: null,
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
  loanYears: EMPTY_PREQUAL_INPUT.loanYears,
  annualRatePercent: EMPTY_PREQUAL_INPUT.annualRatePercent,
  monthlyCosts: null,
  insuranceMonthly: null,
  otherMonthly: null,
}

export function buyerPlanOfferInput(input: BuyerPlanInput): OfferCostsInput {
  return {
    ...EMPTY_OFFER_INPUT,
    askingPrice: input.askingPrice,
    offerPrice: input.offerPrice,
    areaSqm: input.areaSqm,
    currency: input.currency,
    commissionPercent: input.commissionPercent,
    commissionFixed: input.commissionFixed,
    commissionDeclaredZero: input.commissionDeclaredZero,
    notary: input.notary,
    landBook: input.landBook,
    evaluation: input.evaluation,
    bankFees: input.bankFees,
    insuranceUpfront: input.insuranceUpfront,
    otherUpfront: input.otherUpfront,
    downPaymentPercent: input.downPaymentPercent,
    loanYears: input.loanYears,
    annualRatePercent: input.annualRatePercent,
    monthlyCosts: input.monthlyCosts,
    insuranceMonthly: input.insuranceMonthly,
    otherMonthly: input.otherMonthly,
  }
}

export function buyerPlanPrequalInput(input: BuyerPlanInput): PrequalInput {
  return {
    monthlyIncome: input.monthlyIncome,
    monthlyDebts: input.monthlyDebts,
    downPayment: input.cashAvailable,
    // The price being tested is the same effective price as the offer side.
    targetPrice: effectivePrice(buyerPlanOfferInput(input)),
    thresholdPercent: input.thresholdPercent,
    annualRatePercent: input.annualRatePercent,
    loanYears: input.loanYears,
    currency: input.currency,
  }
}

export type BuyerPlanSectionState = 'complete' | 'partial' | 'unknown'

export interface BuyerPlanResult {
  prequal: PrequalResult
  acquisition: AcquisitionSummary
  monthly: MonthlyOwnership
  /** Effective price modelled (offer, else asking); null = unknown. */
  price: number | null
  sections: {
    budget: BuyerPlanSectionState
    upfront: BuyerPlanSectionState
    monthly: BuyerPlanSectionState
  }
  /** Every unknown across the plan, deduplicated, in reading order. */
  unknowns: string[]
  cashCheck: {
    cashAvailable: number | null
    knownCashToClose: number | null
    /** True while some upfront cost is unknown: need is a floor. */
    needIsPartial: boolean
    /**
     * cashAvailable − knownCashToClose. Negative = shortfall of at
     * least that much. Positive is a real surplus ONLY when
     * needIsPartial is false; otherwise unknown costs may eat it.
     */
    gap: number | null
    surplusClaimable: boolean
  }
  priceVsMax: {
    maxPrice: number | null
    /** price − maxPrice; null while either side is unknown. */
    delta: number | null
    withinMax: boolean | null
  }
  monthlyVsBudget: {
    knownMonthlyTotal: number | null
    monthlyPaymentBudget: number | null
    isPartial: boolean
    /** knownMonthlyTotal − monthlyPaymentBudget; null if either unknown. */
    delta: number | null
  }
}

function sane(value: number | null): number | null {
  return value !== null && Number.isFinite(value) && value >= 0 ? value : null
}

export function computeBuyerPlan(input: BuyerPlanInput): BuyerPlanResult {
  const offerInput = buyerPlanOfferInput(input)
  const prequal = computePrequal(buyerPlanPrequalInput(input))
  const acquisition = computeAcquisition(offerInput)
  const monthly = computeMonthlyOwnership(offerInput, acquisition.mortgage)
  const price = effectivePrice(offerInput)
  const cashAvailable = sane(input.cashAvailable)

  const budgetState: BuyerPlanSectionState =
    prequal.monthlyPaymentBudget === null
      ? 'unknown'
      : prequal.unknowns.length > 0
        ? 'partial'
        : 'complete'
  const upfrontState: BuyerPlanSectionState =
    acquisition.knownTotal === null
      ? 'unknown'
      : acquisition.isPartial || acquisition.cashIsPartial
        ? 'partial'
        : 'complete'
  const monthlyState: BuyerPlanSectionState =
    monthly.knownTotal === null
      ? 'unknown'
      : monthly.isPartial
        ? 'partial'
        : 'complete'

  const unknowns = [
    ...new Set([
      ...prequal.unknowns,
      ...acquisition.unknownLabels,
      ...monthly.unknownLabels,
    ]),
  ]

  const knownCashToClose = acquisition.knownCashToClose
  const gap =
    cashAvailable !== null && knownCashToClose !== null
      ? cashAvailable - knownCashToClose
      : null

  return {
    prequal,
    acquisition,
    monthly,
    price,
    sections: { budget: budgetState, upfront: upfrontState, monthly: monthlyState },
    unknowns,
    cashCheck: {
      cashAvailable,
      knownCashToClose,
      needIsPartial: acquisition.cashIsPartial,
      gap,
      surplusClaimable: gap !== null && gap >= 0 && !acquisition.cashIsPartial,
    },
    priceVsMax: {
      maxPrice: prequal.maxPrice,
      delta:
        price !== null && prequal.maxPrice !== null ? price - prequal.maxPrice : null,
      withinMax:
        price !== null && prequal.maxPrice !== null
          ? price <= prequal.maxPrice
          : null,
    },
    monthlyVsBudget: {
      knownMonthlyTotal: monthly.knownTotal,
      monthlyPaymentBudget: prequal.monthlyPaymentBudget,
      isPartial: monthly.isPartial,
      delta:
        monthly.knownTotal !== null && prequal.monthlyPaymentBudget !== null
          ? monthly.knownTotal - prequal.monthlyPaymentBudget
          : null,
    },
  }
}

/**
 * Browser-local saved plan (explicit save only). Validation reuses the
 * two modules' URL-param ranges: every numeric field round-trips
 * through serialize/parse, so out-of-range or non-numeric stored values
 * come back unknown (null), never trusted as-is.
 */
export interface SavedBuyerPlan {
  input: BuyerPlanInput
  savedAt: string
}

const NUMERIC_KEYS = [
  'monthlyIncome',
  'monthlyDebts',
  'cashAvailable',
  'thresholdPercent',
  'askingPrice',
  'offerPrice',
  'areaSqm',
  'commissionPercent',
  'commissionFixed',
  'notary',
  'landBook',
  'evaluation',
  'bankFees',
  'insuranceUpfront',
  'otherUpfront',
  'downPaymentPercent',
  'loanYears',
  'annualRatePercent',
  'monthlyCosts',
  'insuranceMonthly',
  'otherMonthly',
] as const

function validatedInput(raw: Record<string, unknown>): BuyerPlanInput {
  const candidate: BuyerPlanInput = { ...EMPTY_BUYER_PLAN }
  for (const key of NUMERIC_KEYS) {
    const value = raw[key]
    candidate[key] =
      typeof value === 'number' && Number.isFinite(value) ? value : null
  }
  candidate.currency = raw.currency === 'RON' ? 'RON' : 'EUR'
  candidate.commissionDeclaredZero = raw.commissionDeclaredZero === true

  // Range-validate via the existing param parsers (single source).
  const offer = parseOfferParams(serializeOfferParams(buyerPlanOfferInput(candidate)))
  const prequal = parsePrequalParams(
    serializePrequalParams(buyerPlanPrequalInput(candidate)),
  )
  return {
    ...candidate,
    monthlyIncome: prequal.monthlyIncome ?? null,
    monthlyDebts: prequal.monthlyDebts ?? null,
    cashAvailable: prequal.downPayment ?? null,
    thresholdPercent: prequal.thresholdPercent ?? null,
    askingPrice: offer.askingPrice ?? null,
    offerPrice: offer.offerPrice ?? null,
    areaSqm: offer.areaSqm ?? null,
    commissionPercent: offer.commissionPercent ?? null,
    commissionFixed: offer.commissionFixed ?? null,
    commissionDeclaredZero: offer.commissionDeclaredZero === true,
    notary: offer.notary ?? null,
    landBook: offer.landBook ?? null,
    evaluation: offer.evaluation ?? null,
    bankFees: offer.bankFees ?? null,
    insuranceUpfront: offer.insuranceUpfront ?? null,
    otherUpfront: offer.otherUpfront ?? null,
    downPaymentPercent: offer.downPaymentPercent ?? null,
    loanYears: offer.loanYears ?? prequal.loanYears ?? null,
    annualRatePercent: offer.annualRatePercent ?? prequal.annualRatePercent ?? null,
    monthlyCosts: offer.monthlyCosts ?? null,
    insuranceMonthly: offer.insuranceMonthly ?? null,
    otherMonthly: offer.otherMonthly ?? null,
  }
}

export function parseSavedBuyerPlan(raw: string | null): SavedBuyerPlan | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const row = parsed as Record<string, unknown>
    if (typeof row.savedAt !== 'string' || Number.isNaN(Date.parse(row.savedAt))) {
      return null
    }
    if (typeof row.input !== 'object' || row.input === null) return null
    return {
      input: validatedInput(row.input as Record<string, unknown>),
      savedAt: row.savedAt,
    }
  } catch {
    return null
  }
}

function money(value: number | null, currency: string): string {
  return value === null ? 'necunoscut' : formatPrice(value, currency)
}

/** Plain-text printable summary: partial totals stay labelled partial. */
export function formatBuyerPlanSummary(input: {
  plan: BuyerPlanInput
  result: BuyerPlanResult
  printedAt: string
}): string {
  const { plan, result, printedAt } = input
  const currency = plan.currency
  const partial = (isPartial: boolean) => (isPartial ? ' (parțial — vezi necunoscutele)' : '')
  const lines = [
    'Plan de cumpărare — rezumat orientativ (HQS Imobiliare)',
    `Generat la ${printedAt}. Toate sumele în ${currency}; nicio conversie valutară.`,
    '',
    `Preț modelat (ofertă sau preț cerut): ${money(result.price, currency)}`,
    `Buget lunar pentru o rată nouă, la pragul ales de tine: ${money(result.prequal.monthlyPaymentBudget, currency)}`,
    `Preț maxim aritmetic (credit + numerar cunoscut): ${money(result.prequal.maxPrice, currency)}`,
    `Cost total de achiziție cunoscut: ${money(result.acquisition.knownTotal, currency)}${partial(result.acquisition.isPartial)}`,
    `Numerar necesar la semnare (avans + costuri cunoscute): ${money(result.cashCheck.knownCashToClose, currency)}${partial(result.cashCheck.needIsPartial)}`,
    `Numerar disponibil introdus: ${money(result.cashCheck.cashAvailable, currency)}`,
  ]
  if (result.cashCheck.gap !== null && result.cashCheck.gap < 0) {
    lines.push(
      `Lipsesc cel puțin ${money(-result.cashCheck.gap, currency)} față de costurile cunoscute.`,
    )
  } else if (result.cashCheck.surplusClaimable) {
    lines.push(
      `Rămân ${money(result.cashCheck.gap, currency)} după costurile complete introduse.`,
    )
  } else if (result.cashCheck.gap !== null) {
    lines.push(
      'Numerarul acoperă costurile cunoscute, dar unele costuri sunt necunoscute, deci surplusul nu poate fi afirmat.',
    )
  }
  lines.push(
    `Cost lunar cunoscut (rată + costuri lunare cunoscute): ${money(result.monthly.knownTotal, currency)}${partial(result.monthly.isPartial)}`,
  )
  if (result.unknowns.length > 0) {
    lines.push('', `Necunoscute, neincluse în totaluri: ${result.unknowns.join(', ')}.`)
  }
  lines.push('', BUYER_PLAN_DISCLAIMER)
  return lines.join('\n')
}
