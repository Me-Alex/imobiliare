import { mortgageEstimate, type MortgageEstimate } from './listing-trust'

/**
 * Side-by-side mortgage scenario comparison (Phase 33).
 *
 * Honesty rules, same as offer-costs.ts / rent-vs-buy.ts:
 * - Every figure is a user input. This module contains no bank rates,
 *   no lender names and no ranking: scenarios are labelled by the user
 *   ("Scenariul A" by default) and are never sorted or badged as best.
 *   A lower monthly payment can mean a longer term and a higher total
 *   cost; both numbers are shown and the judgement stays with the user.
 * - Empty means unknown, never 0. An explicitly typed 0 is a known zero
 *   ("the bank confirmed no fee") and completes that line. Totals that
 *   miss inputs are labelled partial and list what is missing.
 * - A difference versus the baseline scenario is only computed when
 *   BOTH sides are complete for that metric. Comparing a known total
 *   against a partial one would reward whichever scenario left more
 *   fields blank, so those deltas stay null. Total interest is the
 *   exception: it depends only on price/down/term/rate, so it is
 *   comparable whenever both mortgages are computable.
 * - Out-of-range input is reported as an issue and treated as unknown;
 *   it is never silently clamped into a different loan than typed.
 * - The arithmetic assumes the entered rate, monthly fees and insurance
 *   stay constant for the whole term, with no early repayment. It is
 *   not DAE/APR and not a credit offer: DAE depends on each bank's own
 *   fee timing, which this model does not encode.
 * - One shared property price/currency for all scenarios: this compares
 *   loan offers for the same purchase. Currency is never converted.
 */

export const MIN_SCENARIOS = 2
export const MAX_SCENARIOS = 4
export const MAX_LABEL_LENGTH = 40

export interface MortgageScenarioInput {
  /** User-editable label. Defaults to "Scenariul A/B/…" — never a lender. */
  label: string
  /** Annual nominal rate in percent, from the user's own offer. */
  annualRatePercent: number | null
  loanYears: number | null
  downPaymentPercent: number | null
  /** One-off bank fees at signing. Null = unknown, 0 = confirmed none. */
  bankFeesUpfront: number | null
  /** Insurance paid upfront (PAD / facultative). Null = unknown. */
  insuranceUpfront: number | null
  otherUpfrontFees: number | null
  /** Recurring monthly loan administration fee. Null = unknown. */
  monthlyFees: number | null
  /** Recurring monthly insurance. Null = unknown. */
  insuranceMonthly: number | null
  otherMonthlyFees: number | null
}

export interface MortgageComparisonInput {
  /** Shared purchase price for every scenario. Null = unknown. */
  price: number | null
  currency: string
  scenarios: MortgageScenarioInput[]
  /** Index into scenarios used as the difference reference. */
  baselineIndex: number
}

export type ScenarioNumericKey = Exclude<keyof MortgageScenarioInput, 'label'>

export const SCENARIO_FIELD_LABELS: Record<ScenarioNumericKey, string> = {
  annualRatePercent: 'Dobândă anuală (%)',
  loanYears: 'Perioadă (ani)',
  downPaymentPercent: 'Avans (%)',
  bankFeesUpfront: 'Comisioane bancare la semnare',
  insuranceUpfront: 'Asigurări plătite la început',
  otherUpfrontFees: 'Alte comisioane la semnare',
  monthlyFees: 'Comision lunar de administrare',
  insuranceMonthly: 'Asigurare lunară',
  otherMonthlyFees: 'Alte costuri lunare ale creditului',
}

export const SCENARIO_FIELD_RANGES: Record<ScenarioNumericKey, { min: number; max: number }> = {
  annualRatePercent: { min: 0, max: 30 },
  loanYears: { min: 1, max: 35 },
  downPaymentPercent: { min: 0, max: 90 },
  bankFeesUpfront: { min: 0, max: 10_000_000 },
  insuranceUpfront: { min: 0, max: 10_000_000 },
  otherUpfrontFees: { min: 0, max: 10_000_000 },
  monthlyFees: { min: 0, max: 1_000_000 },
  insuranceMonthly: { min: 0, max: 1_000_000 },
  otherMonthlyFees: { min: 0, max: 1_000_000 },
}

export const PRICE_RANGE = { min: 0, max: 100_000_000 } as const

const UPFRONT_KEYS = ['bankFeesUpfront', 'insuranceUpfront', 'otherUpfrontFees'] as const
const MONTHLY_KEYS = ['monthlyFees', 'insuranceMonthly', 'otherMonthlyFees'] as const
const MORTGAGE_KEYS = ['annualRatePercent', 'loanYears', 'downPaymentPercent'] as const

export function defaultScenarioLabel(index: number): string {
  return `Scenariul ${String.fromCharCode(65 + index)}`
}

export function emptyScenario(index: number): MortgageScenarioInput {
  return {
    label: defaultScenarioLabel(index),
    annualRatePercent: null,
    loanYears: null,
    downPaymentPercent: null,
    bankFeesUpfront: null,
    insuranceUpfront: null,
    otherUpfrontFees: null,
    monthlyFees: null,
    insuranceMonthly: null,
    otherMonthlyFees: null,
  }
}

export function emptyComparison(): MortgageComparisonInput {
  return {
    price: null,
    currency: 'EUR',
    scenarios: [emptyScenario(0), emptyScenario(1)],
    baselineIndex: 0,
  }
}

export function sanitizeLabel(raw: string, index: number): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH)
  return cleaned === '' ? defaultScenarioLabel(index) : cleaned
}

/**
 * A field is usable only inside its stated range (loan term must also be
 * a whole number of years). Anything else is unknown + an issue, never
 * clamped. Returns the value when usable, null otherwise.
 */
export function usableScenarioValue(
  scenario: MortgageScenarioInput,
  key: ScenarioNumericKey,
): number | null {
  const value = scenario[key]
  if (value === null || !Number.isFinite(value)) return null
  const { min, max } = SCENARIO_FIELD_RANGES[key]
  if (value < min || value > max) return null
  if (key === 'loanYears' && !Number.isInteger(value)) return null
  return value
}

function usablePrice(price: number | null): number | null {
  if (price === null || !Number.isFinite(price)) return null
  return price > PRICE_RANGE.min && price <= PRICE_RANGE.max ? price : null
}

export interface ScenarioResult {
  index: number
  label: string
  isBaseline: boolean
  /** Annuity estimate from listing-trust.ts; null until price + rate/term/down are usable. */
  mortgage: MortgageEstimate | null
  payments: number | null
  /** Rate/term/down/price problems, in plain Romanian. */
  issues: string[]
  /** Labels of fee/insurance inputs still unknown. */
  unknownLabels: string[]
  /** Every input present and usable — totals below are then complete. */
  isComplete: boolean
  /** Down payment + known one-off fees/insurance. Partial if any unknown. */
  knownCashToClose: number | null
  cashIsPartial: boolean
  /** Mortgage payment + known monthly fees/insurance. */
  knownMonthlyTotal: number | null
  monthlyIsPartial: boolean
  totalInterest: number | null
  /**
   * Known cost of the credit itself over the term: total interest +
   * known one-off fees/insurance + known monthly fees/insurance ×
   * payments. Excludes the price/principal.
   */
  knownCreditCost: number | null
  /**
   * Known all-in cost over the term: down payment + all mortgage
   * payments + known one-off and monthly fees/insurance. Includes the
   * purchase price (down + principal), so scenarios for the same price
   * differ only by interest and fees.
   */
  knownTotalCost: number | null
  totalIsPartial: boolean
}

export interface ScenarioDelta {
  /** Scenario minus baseline. Null unless both sides complete for it. */
  monthlyTotal: number | null
  totalInterest: number | null
  totalCost: number | null
  cashToClose: number | null
}

export interface MortgageComparisonResult {
  price: number | null
  currency: string
  baselineIndex: number
  scenarios: ScenarioResult[]
  /** Parallel to scenarios; the baseline's own entry is all null. */
  deltasVsBaseline: ScenarioDelta[]
}

function computeScenario(
  input: MortgageComparisonInput,
  scenario: MortgageScenarioInput,
  index: number,
  price: number | null,
): ScenarioResult {
  const issues: string[] = []
  if (price === null) {
    issues.push(
      input.price === null
        ? 'Prețul proprietății lipsește.'
        : 'Prețul proprietății este în afara intervalului acceptat.',
    )
  }
  const values = {} as Record<ScenarioNumericKey, number | null>
  for (const key of Object.keys(SCENARIO_FIELD_LABELS) as ScenarioNumericKey[]) {
    values[key] = usableScenarioValue(scenario, key)
    if (scenario[key] !== null && values[key] === null) {
      const { min, max } = SCENARIO_FIELD_RANGES[key]
      issues.push(
        key === 'loanYears'
          ? `${SCENARIO_FIELD_LABELS[key]}: folosește un număr întreg între ${min} și ${max}.`
          : `${SCENARIO_FIELD_LABELS[key]}: valoare în afara intervalului ${min}–${max}.`,
      )
    }
  }

  const mortgageReady =
    price !== null && MORTGAGE_KEYS.every((key) => values[key] !== null)
  const mortgage = mortgageReady
    ? mortgageEstimate({
        price,
        downPaymentPercent: values.downPaymentPercent ?? 0,
        years: values.loanYears ?? 0,
        annualRatePercent: values.annualRatePercent ?? 0,
      })
    : null
  const payments = mortgage && values.loanYears !== null ? values.loanYears * 12 : null

  const unknownLabels = [...UPFRONT_KEYS, ...MONTHLY_KEYS]
    .filter((key) => values[key] === null)
    .map((key) => SCENARIO_FIELD_LABELS[key])
  const upfrontUnknown = UPFRONT_KEYS.some((key) => values[key] === null)
  const monthlyUnknown = MONTHLY_KEYS.some((key) => values[key] === null)
  const knownUpfront = UPFRONT_KEYS.reduce((sum, key) => sum + (values[key] ?? 0), 0)
  const knownMonthlyExtras = MONTHLY_KEYS.reduce((sum, key) => sum + (values[key] ?? 0), 0)

  const knownCashToClose = mortgage ? mortgage.downPayment + knownUpfront : null
  const knownMonthlyTotal = mortgage ? mortgage.monthlyPayment + knownMonthlyExtras : null
  const knownCreditCost =
    mortgage && payments !== null
      ? mortgage.totalInterest + knownUpfront + knownMonthlyExtras * payments
      : null
  const knownTotalCost =
    mortgage && payments !== null
      ? mortgage.downPayment + mortgage.totalPaid + knownUpfront + knownMonthlyExtras * payments
      : null

  return {
    index,
    label: sanitizeLabel(scenario.label, index),
    isBaseline: index === input.baselineIndex,
    mortgage,
    payments,
    issues,
    unknownLabels,
    isComplete: mortgage !== null && unknownLabels.length === 0 && issues.length === 0,
    knownCashToClose,
    cashIsPartial: upfrontUnknown,
    knownMonthlyTotal,
    monthlyIsPartial: monthlyUnknown,
    totalInterest: mortgage ? mortgage.totalInterest : null,
    knownCreditCost,
    knownTotalCost,
    totalIsPartial: upfrontUnknown || monthlyUnknown,
  }
}

function delta(
  scenarioValue: number | null,
  baselineValue: number | null,
  bothComplete: boolean,
): number | null {
  if (!bothComplete || scenarioValue === null || baselineValue === null) return null
  return scenarioValue - baselineValue
}

export function computeMortgageComparison(
  input: MortgageComparisonInput,
): MortgageComparisonResult {
  const scenarios = input.scenarios.slice(0, MAX_SCENARIOS)
  const baselineIndex =
    input.baselineIndex >= 0 && input.baselineIndex < scenarios.length
      ? input.baselineIndex
      : 0
  const normalized: MortgageComparisonInput = { ...input, scenarios, baselineIndex }
  const price = usablePrice(input.price)
  const results = scenarios.map((scenario, index) =>
    computeScenario(normalized, scenario, index, price),
  )
  const baseline = results[baselineIndex]

  const deltasVsBaseline = results.map((result): ScenarioDelta => {
    if (!baseline || result.index === baselineIndex) {
      return { monthlyTotal: null, totalInterest: null, totalCost: null, cashToClose: null }
    }
    return {
      monthlyTotal: delta(
        result.knownMonthlyTotal,
        baseline.knownMonthlyTotal,
        !result.monthlyIsPartial && !baseline.monthlyIsPartial,
      ),
      // Interest depends only on the mortgage inputs, so it stays
      // comparable even while fees/insurance are still unknown.
      totalInterest: delta(result.totalInterest, baseline.totalInterest, true),
      totalCost: delta(
        result.knownTotalCost,
        baseline.knownTotalCost,
        !result.totalIsPartial && !baseline.totalIsPartial,
      ),
      cashToClose: delta(
        result.knownCashToClose,
        baseline.knownCashToClose,
        !result.cashIsPartial && !baseline.cashIsPartial,
      ),
    }
  })

  return {
    price,
    currency: input.currency === 'RON' ? 'RON' : 'EUR',
    baselineIndex,
    scenarios: results,
    deltasVsBaseline,
  }
}

/**
 * Shareable URL state, Romanian params like the other calculators.
 * Scenario i (1-based) uses `s{i}-…`; unknown inputs are omitted and a
 * known 0 is kept as `=0`. The shared price reuses `pret`, so a listing
 * calculator link seeds the price; legacy `avans/ani/dobanda` seed
 * scenario 1 only when no `s1-…` params are present at all.
 */
const SCENARIO_PARAMS: Record<ScenarioNumericKey, string> = {
  annualRatePercent: 'dobanda',
  loanYears: 'ani',
  downPaymentPercent: 'avans',
  bankFeesUpfront: 'comisioane',
  insuranceUpfront: 'asigurari-initial',
  otherUpfrontFees: 'alte-initial',
  monthlyFees: 'comision-lunar',
  insuranceMonthly: 'asigurare-lunara',
  otherMonthlyFees: 'alte-lunare',
}

function parseNumber(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null
  const value = Number(raw.replace(',', '.'))
  return Number.isFinite(value) ? value : null
}

export function parseMortgageComparisonParams(
  params: URLSearchParams,
): MortgageComparisonInput {
  const input = emptyComparison()
  const price = parseNumber(params.get('pret'))
  input.price = usablePrice(price)
  if (params.get('moneda') === 'RON') input.currency = 'RON'

  let highest = 0
  for (let i = 1; i <= MAX_SCENARIOS; i++) {
    const prefix = `s${i}-`
    const hasAny = [...params.keys()].some((key) => key.startsWith(prefix))
    if (!hasAny) continue
    highest = i
    const scenario = emptyScenario(i - 1)
    const label = params.get(`${prefix}eticheta`)
    if (label !== null) scenario.label = sanitizeLabel(label, i - 1)
    for (const key of Object.keys(SCENARIO_PARAMS) as ScenarioNumericKey[]) {
      const parsed = parseNumber(params.get(`${prefix}${SCENARIO_PARAMS[key]}`))
      scenario[key] = parsed
      // Drop out-of-range values at the border: unknown, not clamped.
      if (usableScenarioValue(scenario, key) === null) scenario[key] = null
    }
    while (input.scenarios.length < i) {
      input.scenarios.push(emptyScenario(input.scenarios.length))
    }
    input.scenarios[i - 1] = scenario
  }
  const declaredCount = parseNumber(params.get('scenarii'))
  const count =
    declaredCount !== null && Number.isInteger(declaredCount)
      ? Math.min(MAX_SCENARIOS, Math.max(MIN_SCENARIOS, declaredCount, highest))
      : Math.max(MIN_SCENARIOS, highest)
  while (input.scenarios.length < count) {
    input.scenarios.push(emptyScenario(input.scenarios.length))
  }
  input.scenarios = input.scenarios.slice(0, count)

  if (highest === 0) {
    // Legacy single-calculator link: seed scenario 1, keep scenario 2 empty.
    const legacy: Array<[ScenarioNumericKey, string]> = [
      ['downPaymentPercent', 'avans'],
      ['loanYears', 'ani'],
      ['annualRatePercent', 'dobanda'],
    ]
    const first = input.scenarios[0] ?? emptyScenario(0)
    for (const [key, param] of legacy) {
      first[key] = parseNumber(params.get(param))
      if (usableScenarioValue(first, key) === null) first[key] = null
    }
    input.scenarios[0] = first
  }

  const baseline = parseNumber(params.get('baza'))
  if (
    baseline !== null &&
    Number.isInteger(baseline) &&
    baseline >= 1 &&
    baseline <= input.scenarios.length
  ) {
    input.baselineIndex = baseline - 1
  }
  return input
}

export function serializeMortgageComparisonParams(
  input: MortgageComparisonInput,
): URLSearchParams {
  const params = new URLSearchParams()
  const price = usablePrice(input.price)
  if (price !== null) params.set('pret', String(price))
  if (input.currency === 'RON') params.set('moneda', 'RON')
  input.scenarios.slice(0, MAX_SCENARIOS).forEach((scenario, index) => {
    const prefix = `s${index + 1}-`
    const label = sanitizeLabel(scenario.label, index)
    if (label !== defaultScenarioLabel(index)) params.set(`${prefix}eticheta`, label)
    for (const key of Object.keys(SCENARIO_PARAMS) as ScenarioNumericKey[]) {
      const value = usableScenarioValue(scenario, key)
      if (value !== null) params.set(`${prefix}${SCENARIO_PARAMS[key]}`, String(value))
    }
  })
  if (input.scenarios.length > MIN_SCENARIOS) {
    params.set('scenarii', String(Math.min(MAX_SCENARIOS, input.scenarios.length)))
  }
  if (input.baselineIndex > 0) params.set('baza', String(input.baselineIndex + 1))
  return params
}

export function buildMortgageComparisonUrl(input: MortgageComparisonInput): string {
  const query = serializeMortgageComparisonParams(input).toString()
  return query
    ? `/calculator-ipotecar?${query}#comparatie-credite`
    : '/calculator-ipotecar#comparatie-credite'
}
