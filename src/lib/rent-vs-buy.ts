import { mortgageEstimate, type MortgageEstimate } from './listing-trust'
import type { Property } from './types'
import { transactionKind } from './zone-evidence'

/**
 * Rent vs buy model (Phase 21).
 *
 * Honesty rules, same as offer-costs.ts, but stricter: there are NO
 * prefilled example numbers at all — no default rent increase, no
 * example interest rate, no assumed appreciation, no default horizon.
 * Every input starts empty (unknown) unless the user types it, the URL
 * carries it, or a real listing declares it. A total that misses an
 * input is labelled partial and lists what is missing; the head-to-head
 * verdict ("mai ieftin să…") is only produced when BOTH sides are
 * complete, because comparing a partial rent total with a complete buy
 * total would be a fabricated conclusion.
 *
 * The deposit is cash tied up at signing, not a cost: it is reported
 * separately and never added to the rent cost total (its return depends
 * on the contract, which this model does not know).
 *
 * Currency mismatches are never converted (no invented FX rate).
 */

export interface RentVsBuyInput {
  currency: string
  /** Years the user plans to stay. Null = not chosen yet, no totals. */
  horizonYears: number | null
  // Rent side
  monthlyRent: number | null
  /** Întreținere + utilități while renting, per month. */
  rentMonthlyCosts: number | null
  /** User's own assumption; null = unknown, rent total stays partial. */
  rentAnnualIncreasePercent: number | null
  /** Deposit (cash tied up, reported separately, not a cost). */
  rentDeposit: number | null
  /** One-off tenant commission. Null = unknown. */
  rentCommission: number | null
  // Buy side
  purchasePrice: number | null
  downPaymentPercent: number | null
  loanYears: number | null
  /** From the user's bank offer; never a market claim. */
  annualRatePercent: number | null
  /** Notary, land book, evaluation, buyer commission — one editable sum. */
  acquisitionCosts: number | null
  /** Întreținere + utilități + insurance while owning, per month. */
  ownershipMonthlyCosts: number | null
  /** User's own assumption; null = resale value unknown. */
  annualAppreciationPercent: number | null
  /** Costs of selling at the horizon (commission etc.). Null = unknown. */
  sellingCosts: number | null
}

export const EMPTY_RENT_VS_BUY_INPUT: RentVsBuyInput = {
  currency: 'EUR',
  horizonYears: null,
  monthlyRent: null,
  rentMonthlyCosts: null,
  rentAnnualIncreasePercent: null,
  rentDeposit: null,
  rentCommission: null,
  purchasePrice: null,
  downPaymentPercent: null,
  loanYears: null,
  annualRatePercent: null,
  acquisitionCosts: null,
  ownershipMonthlyCosts: null,
  annualAppreciationPercent: null,
  sellingCosts: null,
}

export const RENT_VS_BUY_LABELS = {
  monthlyRent: 'Chirie lunară',
  rentMonthlyCosts: 'Întreținere + utilități la închiriere',
  rentAnnualIncreasePercent: 'Creștere anuală a chiriei (presupunerea ta)',
  rentCommission: 'Comision de intermediere la închiriere',
  purchasePrice: 'Preț de cumpărare',
  downPaymentPercent: 'Avans (%)',
  loanYears: 'Perioadă credit (ani)',
  annualRatePercent: 'Dobândă anuală din oferta băncii (%)',
  acquisitionCosts: 'Costuri de achiziție (notar, carte funciară, evaluare, comision)',
  ownershipMonthlyCosts: 'Costuri lunare ca proprietar (întreținere, utilități, asigurări)',
  annualAppreciationPercent: 'Evoluție anuală a prețului locuinței (presupunerea ta)',
  sellingCosts: 'Costuri de vânzare la finalul orizontului',
} as const

function saneAmount(value: number | null): number | null {
  return value !== null && Number.isFinite(value) && value >= 0 ? value : null
}

function sanePercent(value: number | null, min: number, max: number): number | null {
  return value !== null && Number.isFinite(value) && value >= min && value <= max ? value : null
}

function horizon(input: RentVsBuyInput): number | null {
  const years = input.horizonYears
  if (years === null || !Number.isFinite(years)) return null
  const rounded = Math.round(years)
  return rounded >= 1 && rounded <= 40 ? rounded : null
}

/** Rent paid over `years`, with the user's annual increase applied yearly. */
function rentPaidOverYears(monthlyRent: number, increasePercent: number, years: number): number {
  let total = 0
  for (let year = 0; year < years; year += 1) {
    total += monthlyRent * 12 * Math.pow(1 + increasePercent / 100, year)
  }
  return total
}

export interface RentSide {
  /** Rent over the horizon; null without rent/horizon. Partial when the increase is unknown (flat rent is a floor, not a forecast). */
  totalRent: number | null
  totalMonthlyCosts: number | null
  /** Known cost total (rent + monthly costs + commission). Deposit excluded. */
  knownTotal: number | null
  isPartial: boolean
  unknownLabels: string[]
  /** Cash tied up at signing (deposit), when known. Not a cost. */
  deposit: number | null
  /** First-month outflow from known figures: rent + monthly costs. */
  knownMonthly: number | null
  monthlyIsPartial: boolean
}

export function computeRentSide(input: RentVsBuyInput): RentSide {
  const years = horizon(input)
  const rent = saneAmount(input.monthlyRent)
  const monthlyCosts = saneAmount(input.rentMonthlyCosts)
  const increase = sanePercent(input.rentAnnualIncreasePercent, -20, 30)
  const commission = saneAmount(input.rentCommission)
  const deposit = saneAmount(input.rentDeposit)

  const unknownLabels: string[] = []
  if (rent === null || rent === 0) unknownLabels.push(RENT_VS_BUY_LABELS.monthlyRent)
  if (monthlyCosts === null) unknownLabels.push(RENT_VS_BUY_LABELS.rentMonthlyCosts)
  if (increase === null) unknownLabels.push(RENT_VS_BUY_LABELS.rentAnnualIncreasePercent)
  if (commission === null) unknownLabels.push(RENT_VS_BUY_LABELS.rentCommission)

  const totalRent = years !== null && rent !== null && rent > 0
    ? rentPaidOverYears(rent, increase ?? 0, years)
    : null
  const totalMonthlyCosts = years !== null && monthlyCosts !== null
    ? monthlyCosts * 12 * years
    : null
  const knownParts = [totalRent, totalMonthlyCosts, commission].filter(
    (value): value is number => value !== null,
  )
  return {
    totalRent,
    totalMonthlyCosts,
    knownTotal: years !== null && knownParts.length > 0
      ? knownParts.reduce((sum, value) => sum + value, 0)
      : null,
    isPartial: unknownLabels.length > 0,
    unknownLabels,
    deposit,
    knownMonthly: rent !== null && rent > 0 ? rent + (monthlyCosts ?? 0) : null,
    monthlyIsPartial: monthlyCosts === null,
  }
}

export interface BuySide {
  mortgage: MortgageEstimate | null
  /** Mortgage payments made within the horizon. */
  paymentsInHorizon: number | null
  interestInHorizon: number | null
  principalRepaidInHorizon: number | null
  remainingBalance: number | null
  totalMonthlyCosts: number | null
  /** Resale value at the horizon under the user's appreciation assumption. */
  resaleValue: number | null
  /** Equity at the horizon: resale − remaining balance − selling costs. */
  equityAtHorizon: number | null
  /** Cash needed at signing from known figures: down payment + acquisition costs. */
  knownCashToClose: number | null
  cashIsPartial: boolean
  /**
   * Net cost of owning over the horizon:
   * price + acquisition + interest in horizon + monthly costs
   * − resale + selling costs. Null unless every term is known —
   * a partial net cost would silently favour buying.
   */
  netCost: number | null
  isPartial: boolean
  unknownLabels: string[]
  knownMonthly: number | null
  monthlyIsPartial: boolean
}

export function computeBuySide(input: RentVsBuyInput): BuySide {
  const years = horizon(input)
  const price = saneAmount(input.purchasePrice)
  const downPct = sanePercent(input.downPaymentPercent, 0, 90)
  const loanYears = input.loanYears !== null && Number.isFinite(input.loanYears)
    ? Math.min(35, Math.max(1, Math.round(input.loanYears)))
    : null
  const rate = sanePercent(input.annualRatePercent, 0, 30)
  const acquisition = saneAmount(input.acquisitionCosts)
  const monthlyCosts = saneAmount(input.ownershipMonthlyCosts)
  const appreciation = sanePercent(input.annualAppreciationPercent, -20, 30)
  const selling = saneAmount(input.sellingCosts)

  const unknownLabels: string[] = []
  if (price === null || price === 0) unknownLabels.push(RENT_VS_BUY_LABELS.purchasePrice)
  if (downPct === null) unknownLabels.push(RENT_VS_BUY_LABELS.downPaymentPercent)
  if (loanYears === null) unknownLabels.push(RENT_VS_BUY_LABELS.loanYears)
  if (rate === null) unknownLabels.push(RENT_VS_BUY_LABELS.annualRatePercent)
  if (acquisition === null) unknownLabels.push(RENT_VS_BUY_LABELS.acquisitionCosts)
  if (monthlyCosts === null) unknownLabels.push(RENT_VS_BUY_LABELS.ownershipMonthlyCosts)
  if (appreciation === null) unknownLabels.push(RENT_VS_BUY_LABELS.annualAppreciationPercent)
  if (selling === null) unknownLabels.push(RENT_VS_BUY_LABELS.sellingCosts)

  const mortgage = price !== null && price > 0 && downPct !== null && loanYears !== null && rate !== null
    ? mortgageEstimate({ price, downPaymentPercent: downPct, years: loanYears, annualRatePercent: rate })
    : null

  let paymentsInHorizon: number | null = null
  let interestInHorizon: number | null = null
  let principalRepaidInHorizon: number | null = null
  let remainingBalance: number | null = null
  if (mortgage && years !== null && loanYears !== null && rate !== null) {
    const monthsPaid = Math.min(years, loanYears) * 12
    paymentsInHorizon = mortgage.monthlyPayment * monthsPaid
    const monthlyRate = rate / 100 / 12
    remainingBalance = monthlyRate > 0
      ? mortgage.loanAmount * Math.pow(1 + monthlyRate, monthsPaid)
        - mortgage.monthlyPayment * ((Math.pow(1 + monthlyRate, monthsPaid) - 1) / monthlyRate)
      : mortgage.loanAmount - mortgage.monthlyPayment * monthsPaid
    remainingBalance = Math.max(0, remainingBalance)
    principalRepaidInHorizon = mortgage.loanAmount - remainingBalance
    interestInHorizon = paymentsInHorizon - principalRepaidInHorizon
  }

  const totalMonthlyCosts = years !== null && monthlyCosts !== null
    ? monthlyCosts * 12 * years
    : null
  const resaleValue = years !== null && price !== null && price > 0 && appreciation !== null
    ? price * Math.pow(1 + appreciation / 100, years)
    : null
  const equityAtHorizon = resaleValue !== null && remainingBalance !== null && selling !== null
    ? resaleValue - remainingBalance - selling
    : null
  const netCost = years !== null
    && price !== null && price > 0
    && acquisition !== null
    && interestInHorizon !== null
    && totalMonthlyCosts !== null
    && resaleValue !== null
    && selling !== null
    ? price + acquisition + interestInHorizon + totalMonthlyCosts - resaleValue + selling
    : null

  return {
    mortgage,
    paymentsInHorizon,
    interestInHorizon,
    principalRepaidInHorizon,
    remainingBalance,
    totalMonthlyCosts,
    resaleValue,
    equityAtHorizon,
    knownCashToClose: mortgage ? mortgage.downPayment + (acquisition ?? 0) : null,
    cashIsPartial: acquisition === null,
    netCost,
    isPartial: unknownLabels.length > 0,
    unknownLabels,
    knownMonthly: mortgage ? mortgage.monthlyPayment + (monthlyCosts ?? 0) : null,
    monthlyIsPartial: monthlyCosts === null,
  }
}

export interface RentVsBuySummary {
  horizonYears: number | null
  rent: RentSide
  buy: BuySide
  /** Only when both sides are complete: positive = renting costs more. */
  difference: number | null
  verdict: 'rent-cheaper' | 'buy-cheaper' | 'equal' | null
  /**
   * First year (1..horizon) where cumulative net buy cost drops to or
   * below cumulative rent cost, under the same complete inputs.
   * Null when inputs are incomplete or it never happens in the horizon.
   */
  breakEvenYear: number | null
}

export function computeRentVsBuy(input: RentVsBuyInput): RentVsBuySummary {
  const years = horizon(input)
  const rent = computeRentSide(input)
  const buy = computeBuySide(input)
  const complete = years !== null && !rent.isPartial && !buy.isPartial
    && rent.knownTotal !== null && buy.netCost !== null
  const difference = complete ? rent.knownTotal! - buy.netCost! : null
  const verdict = difference === null
    ? null
    : Math.abs(difference) < 1
      ? 'equal'
      : difference > 0
        ? 'buy-cheaper'
        : 'rent-cheaper'

  let breakEvenYear: number | null = null
  if (complete && years !== null) {
    for (let year = 1; year <= years; year += 1) {
      const atYear: RentVsBuyInput = { ...input, horizonYears: year }
      const rentAtYear = computeRentSide(atYear).knownTotal
      const buyAtYear = computeBuySide(atYear).netCost
      if (rentAtYear !== null && buyAtYear !== null && buyAtYear <= rentAtYear) {
        breakEvenYear = year
        break
      }
    }
  }

  return { horizonYears: years, rent, buy, difference, verdict, breakEvenYear }
}

/**
 * Seed from a listing's declared data only. Demo listings seed nothing
 * (labelled in the UI, excluded here). A rental seeds the rent side
 * (price = monthly rent, declared deposit, declared monthly costs when
 * utilities are not already included in the rent — carrying them then
 * would double-count); a sale seeds the purchase price and declared
 * monthly costs. Amounts in another currency stay unknown.
 */
export function rentVsBuyInputFromProperty(property: Property): RentVsBuyInput {
  const base: RentVsBuyInput = { ...EMPTY_RENT_VS_BUY_INPUT, currency: property.currency || 'EUR' }
  if (property.isDemo || property.price <= 0) return base
  const kind = transactionKind(property.transaction)
  const monthlyCostsKnown = property.monthlyCosts != null
    && (property.monthlyCostsCurrency ?? property.currency) === base.currency
    ? property.monthlyCosts
    : null

  if (kind === 'rent') {
    base.monthlyRent = property.price
    if (property.rentalDepositAmount != null
      && (property.rentalDepositCurrency ?? property.currency) === base.currency) {
      base.rentDeposit = property.rentalDepositAmount
    }
    if (monthlyCostsKnown !== null && property.rentalUtilitiesStatus !== 'INCLUDED') {
      base.rentMonthlyCosts = monthlyCostsKnown
    }
    if (property.commissionType === 'NONE' || property.commissionPayer === 'LANDLORD') {
      base.rentCommission = 0
    } else if (property.commissionPayer !== 'SHARED') {
      if (property.commissionType === 'PERCENT' && property.commissionPercent != null) {
        base.rentCommission = (property.price * property.commissionPercent) / 100
      } else if (property.commissionType === 'FIXED' && property.commissionAmount != null
        && (property.commissionCurrency ?? property.currency) === base.currency) {
        base.rentCommission = property.commissionAmount
      }
    }
  } else if (kind === 'sale') {
    base.purchasePrice = property.price
    if (monthlyCostsKnown !== null) base.ownershipMonthlyCosts = monthlyCostsKnown
  }
  return base
}

/**
 * Shareable URL state with Romanian params, consistent with the offer
 * calculator (pret/avans/dobanda/moneda are shared names with the same
 * meaning, so a link from either calculator seeds the other sensibly).
 * Unknown inputs are omitted, never serialized as 0.
 */
const PARAMS = {
  horizonYears: 'orizont',
  monthlyRent: 'chirie',
  rentMonthlyCosts: 'costuri-chirie',
  rentAnnualIncreasePercent: 'crestere-chirie',
  rentDeposit: 'garantie',
  rentCommission: 'comision-chirie',
  purchasePrice: 'pret',
  downPaymentPercent: 'avans',
  loanYears: 'ani-credit',
  annualRatePercent: 'dobanda',
  acquisitionCosts: 'costuri-achizitie',
  ownershipMonthlyCosts: 'costuri-proprietar',
  annualAppreciationPercent: 'apreciere',
  sellingCosts: 'costuri-vanzare',
} as const

type NumericKey = keyof typeof PARAMS

const RANGES: Record<NumericKey, { min: number; max: number; integer?: boolean }> = {
  horizonYears: { min: 1, max: 40, integer: true },
  monthlyRent: { min: 0, max: 1_000_000 },
  rentMonthlyCosts: { min: 0, max: 1_000_000 },
  rentAnnualIncreasePercent: { min: -20, max: 30 },
  rentDeposit: { min: 0, max: 1_000_000 },
  rentCommission: { min: 0, max: 1_000_000 },
  purchasePrice: { min: 0, max: 100_000_000 },
  downPaymentPercent: { min: 0, max: 90 },
  loanYears: { min: 1, max: 35, integer: true },
  annualRatePercent: { min: 0, max: 30 },
  acquisitionCosts: { min: 0, max: 10_000_000 },
  ownershipMonthlyCosts: { min: 0, max: 1_000_000 },
  annualAppreciationPercent: { min: -20, max: 30 },
  sellingCosts: { min: 0, max: 10_000_000 },
}

function parseParamNumber(raw: string | null, key: NumericKey): number | null {
  if (raw === null || raw.trim() === '') return null
  const value = Number(raw.replace(',', '.'))
  if (!Number.isFinite(value)) return null
  const { min, max, integer } = RANGES[key]
  if (value < min || value > max) return null
  return integer ? Math.round(value) : value
}

export function parseRentVsBuyParams(params: URLSearchParams): Partial<RentVsBuyInput> {
  const parsed: Partial<RentVsBuyInput> = {}
  for (const key of Object.keys(PARAMS) as NumericKey[]) {
    const value = parseParamNumber(params.get(PARAMS[key]), key)
    if (value !== null) parsed[key] = value
  }
  const currency = params.get('moneda')
  if (currency === 'EUR' || currency === 'RON') parsed.currency = currency
  return parsed
}

export function serializeRentVsBuyParams(input: RentVsBuyInput): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of Object.keys(PARAMS) as NumericKey[]) {
    const value = input[key]
    if (value !== null && Number.isFinite(value)) params.set(PARAMS[key], String(value))
  }
  if (input.currency !== 'EUR') params.set('moneda', input.currency)
  return params
}

export function buildRentVsBuyCalculatorUrl(input: RentVsBuyInput): string {
  const query = serializeRentVsBuyParams(input).toString()
  return query ? `/calculator-ipotecar?${query}#chirie-sau-cumparare` : '/calculator-ipotecar#chirie-sau-cumparare'
}
