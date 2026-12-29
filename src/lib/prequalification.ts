import { DOCUMENT_TEMPLATES, DOCUMENT_TEMPLATE_DISCLAIMER } from './document-templates'
import { monthlyPaymentForLoan } from './listing-trust'
import { formatPrice } from './utils'

/**
 * Prequalification planner (Phase 15) — affordability arithmetic only.
 *
 * Honesty rules: this is bank-agnostic planning, NOT a pre-approval.
 * Nothing here states or implies eligibility, approval odds, or any
 * bank's criteria. The debt-to-income figure is a plain arithmetic
 * ratio — (existing monthly obligations + modelled payment) / monthly
 * income — compared only against a threshold the USER edits; the
 * prefilled threshold, rate and term are labelled examples, not bank
 * rules or current pricing. Empty income/obligations/down-payment
 * fields are unknown, never silently 0 (entering 0 is a statement).
 * All amounts share one user-chosen currency; nothing is converted.
 * Document readiness reuses the Phase 14 credit checklist verbatim
 * (general information, source-labelled per item).
 */

export const PREQUAL_DISCLAIMER =
  'Planificare orientativă, independentă de orice bancă: nu este o preaprobare, nu promite eligibilitatea și nu estimează șansele de aprobare. Pragul de îndatorare, dobânda și perioada precompletate sunt exemple editabile, nu criterii bancare și nu oferte. Fiecare bancă își aplică propriile condiții; confirmă-le direct la bancă înainte de orice decizie.'

export interface PrequalInput {
  /** Net monthly income, user-entered. Null = unknown. */
  monthlyIncome: number | null
  /** Existing monthly obligations (other loans etc.). Null = unknown. */
  monthlyDebts: number | null
  /** Cash available for the down payment. Null = unknown. */
  downPayment: number | null
  /** Optional price being tested. Null = only the budget view. */
  targetPrice: number | null
  /** User-editable example threshold (% of income). Not a bank rule. */
  thresholdPercent: number | null
  /** Example rate/term, labelled as such in the UI. */
  annualRatePercent: number | null
  loanYears: number | null
  currency: 'EUR' | 'RON'
}

/** Labelled examples only — same rate/term example as the calculator. */
export const PREQUAL_EXAMPLE = {
  thresholdPercent: 40,
  annualRatePercent: 5.5,
  loanYears: 25,
} as const

export const EMPTY_PREQUAL_INPUT: PrequalInput = {
  monthlyIncome: null,
  monthlyDebts: null,
  downPayment: null,
  targetPrice: null,
  thresholdPercent: PREQUAL_EXAMPLE.thresholdPercent,
  annualRatePercent: PREQUAL_EXAMPLE.annualRatePercent,
  loanYears: PREQUAL_EXAMPLE.loanYears,
  currency: 'EUR',
}

function sane(value: number | null): number | null {
  return value !== null && Number.isFinite(value) && value >= 0 ? value : null
}

/**
 * Largest loan whose annuity payment fits a monthly budget — the exact
 * inverse of monthlyPaymentForLoan. Null when the budget or terms are
 * unusable; a non-positive budget supports no loan (0, stated as such).
 */
export function maxLoanForPayment(
  monthlyBudget: number,
  years: number,
  annualRatePercent: number,
): number | null {
  if (!Number.isFinite(monthlyBudget)) return null
  if (!Number.isFinite(years) || !Number.isFinite(annualRatePercent)) return null
  if (monthlyBudget <= 0) return 0
  const termYears = Math.min(35, Math.max(1, Math.round(years)))
  const rate = Math.min(30, Math.max(0, annualRatePercent))
  const payments = termYears * 12
  const monthlyRate = rate / 100 / 12
  if (monthlyRate === 0) return monthlyBudget * payments
  const factor = Math.pow(1 + monthlyRate, payments)
  return (monthlyBudget * (factor - 1)) / (monthlyRate * factor)
}

export interface PrequalScenario {
  key: 'base' | 'plus1' | 'plus2'
  label: string
  ratePercent: number
  maxLoan: number | null
  /** Max loan + known down payment; null while the down payment is unknown. */
  maxPrice: number | null
  targetPayment: number | null
  /** Arithmetic ratio only: (debts + target payment) / income × 100. */
  targetDtiPercent: number | null
}

export interface PrequalResult {
  /** Income × threshold% − existing obligations. Null while inputs unknown. */
  monthlyPaymentBudget: number | null
  /** True when known obligations already meet/exceed the chosen threshold. */
  budgetExhausted: boolean
  /** Existing obligations as % of income (arithmetic ratio). */
  currentDtiPercent: number | null
  maxLoan: number | null
  maxPrice: number | null
  target: {
    loanNeeded: number
    downPaymentSharePercent: number
    payment: number | null
    dtiPercent: number | null
  } | null
  scenarios: PrequalScenario[]
  /** Labels of inputs still unknown — results depending on them stay null. */
  unknowns: string[]
}

const UNKNOWN_LABELS = {
  monthlyIncome: 'venitul lunar net',
  monthlyDebts: 'obligațiile lunare existente (scrie 0 dacă nu ai)',
  downPayment: 'avansul disponibil',
  thresholdPercent: 'pragul de îndatorare ales de tine',
  annualRatePercent: 'dobânda de exemplu',
  loanYears: 'perioada de exemplu',
} as const

export function computePrequal(input: PrequalInput): PrequalResult {
  const income = sane(input.monthlyIncome)
  const debts = sane(input.monthlyDebts)
  const down = sane(input.downPayment)
  const targetPrice = sane(input.targetPrice)
  const threshold =
    input.thresholdPercent !== null &&
    Number.isFinite(input.thresholdPercent) &&
    input.thresholdPercent > 0 &&
    input.thresholdPercent <= 100
      ? input.thresholdPercent
      : null
  const rate = sane(input.annualRatePercent)
  const years =
    input.loanYears !== null && Number.isFinite(input.loanYears) && input.loanYears >= 1
      ? Math.min(35, Math.round(input.loanYears))
      : null

  const unknowns: string[] = []
  if (income === null || income === 0) unknowns.push(UNKNOWN_LABELS.monthlyIncome)
  if (debts === null) unknowns.push(UNKNOWN_LABELS.monthlyDebts)
  if (down === null) unknowns.push(UNKNOWN_LABELS.downPayment)
  if (threshold === null) unknowns.push(UNKNOWN_LABELS.thresholdPercent)
  if (rate === null) unknowns.push(UNKNOWN_LABELS.annualRatePercent)
  if (years === null) unknowns.push(UNKNOWN_LABELS.loanYears)

  const usableIncome = income !== null && income > 0 ? income : null
  const currentDtiPercent =
    usableIncome !== null && debts !== null ? (debts / usableIncome) * 100 : null
  const monthlyPaymentBudget =
    usableIncome !== null && debts !== null && threshold !== null
      ? (usableIncome * threshold) / 100 - debts
      : null
  const budgetExhausted = monthlyPaymentBudget !== null && monthlyPaymentBudget <= 0

  const loanNeeded =
    targetPrice !== null && targetPrice > 0 && down !== null
      ? Math.max(0, targetPrice - down)
      : null

  const scenarioAt = (
    key: PrequalScenario['key'],
    label: string,
    ratePercent: number,
  ): PrequalScenario => {
    const maxLoan =
      monthlyPaymentBudget !== null && years !== null
        ? maxLoanForPayment(monthlyPaymentBudget, years, ratePercent)
        : null
    const targetPayment =
      loanNeeded !== null && years !== null
        ? monthlyPaymentForLoan(loanNeeded, years, ratePercent)
        : null
    return {
      key,
      label,
      ratePercent,
      maxLoan,
      maxPrice: maxLoan !== null && down !== null ? maxLoan + down : null,
      targetPayment,
      targetDtiPercent:
        targetPayment !== null && debts !== null && usableIncome !== null
          ? ((debts + targetPayment) / usableIncome) * 100
          : null,
    }
  }

  const scenarios =
    rate === null
      ? []
      : [
          scenarioAt('base', `Dobânda de exemplu (${rate}%)`, rate),
          scenarioAt('plus1', `Scenariu de stres: dobândă +1 punct procentual (${rate + 1}%)`, rate + 1),
          scenarioAt('plus2', `Scenariu de stres: dobândă +2 puncte procentuale (${rate + 2}%)`, rate + 2),
        ]
  const base = scenarios[0]

  return {
    monthlyPaymentBudget,
    budgetExhausted,
    currentDtiPercent,
    maxLoan: base?.maxLoan ?? null,
    maxPrice: base?.maxPrice ?? null,
    target:
      loanNeeded !== null && targetPrice !== null && down !== null
        ? {
            loanNeeded,
            downPaymentSharePercent: (Math.min(down, targetPrice) / targetPrice) * 100,
            payment: base?.targetPayment ?? null,
            dtiPercent: base?.targetDtiPercent ?? null,
          }
        : null,
    scenarios,
    unknowns,
  }
}

/** Phase 14 credit checklist, reused as-is (general information). */
export const PREQUAL_DOCUMENTS = DOCUMENT_TEMPLATES.credit

/**
 * Shareable URL state (Romanian params, distinct from the offer-cost
 * params on the same page). Unknowns are omitted, never serialized as
 * 0. Note for the UI: the link carries the figures typed, income
 * included — sharing it shares them.
 */
const PARAMS = {
  monthlyIncome: 'venit',
  monthlyDebts: 'obligatii',
  downPayment: 'avans-disponibil',
  targetPrice: 'pret-tinta',
  thresholdPercent: 'prag-indatorare',
  annualRatePercent: 'dobanda-plan',
  loanYears: 'ani-plan',
} as const

type NumericKey = keyof typeof PARAMS

const RANGES: Record<NumericKey, { min: number; max: number }> = {
  monthlyIncome: { min: 0, max: 10_000_000 },
  monthlyDebts: { min: 0, max: 10_000_000 },
  downPayment: { min: 0, max: 100_000_000 },
  targetPrice: { min: 0, max: 100_000_000 },
  thresholdPercent: { min: 1, max: 100 },
  annualRatePercent: { min: 0, max: 30 },
  loanYears: { min: 1, max: 35 },
}

export function parsePrequalParams(params: URLSearchParams): Partial<PrequalInput> {
  const parsed: Partial<PrequalInput> = {}
  for (const key of Object.keys(PARAMS) as NumericKey[]) {
    const raw = params.get(PARAMS[key])
    if (raw === null || raw.trim() === '') continue
    const value = Number(raw.replace(',', '.'))
    const { min, max } = RANGES[key]
    if (!Number.isFinite(value) || value < min || value > max) continue
    parsed[key] = key === 'loanYears' ? Math.round(value) : value
  }
  const currency = params.get('moneda-plan')
  if (currency === 'EUR' || currency === 'RON') parsed.currency = currency
  return parsed
}

export function serializePrequalParams(input: PrequalInput): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of Object.keys(PARAMS) as NumericKey[]) {
    const value = sane(input[key])
    if (value !== null) params.set(PARAMS[key], String(value))
  }
  if (input.currency !== 'EUR') params.set('moneda-plan', input.currency)
  return params
}

export function buildPrequalUrl(input: PrequalInput): string {
  const query = serializePrequalParams(input).toString()
  return query ? `/calculator-ipotecar?${query}#planificare-credit` : '/calculator-ipotecar#planificare-credit'
}

/**
 * Browser-local saved plan (explicit save only; labelled in the UI as
 * stored on this device, never sent to the server). Parsing validates
 * every field and drops unknown document keys.
 */
export interface SavedPrequalPlan {
  input: PrequalInput
  checkedDocuments: string[]
  savedAt: string
}

export function parseSavedPrequalPlan(raw: string | null): SavedPrequalPlan | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const row = parsed as Record<string, unknown>
    if (typeof row.savedAt !== 'string' || Number.isNaN(Date.parse(row.savedAt))) return null
    if (typeof row.input !== 'object' || row.input === null) return null
    const rawInput = row.input as Record<string, unknown>
    const input: PrequalInput = { ...EMPTY_PREQUAL_INPUT }
    for (const key of Object.keys(PARAMS) as NumericKey[]) {
      const value = rawInput[key]
      const { min, max } = RANGES[key]
      input[key] =
        typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
          ? key === 'loanYears'
            ? Math.round(value)
            : value
          : null
    }
    input.currency = rawInput.currency === 'RON' ? 'RON' : 'EUR'
    const knownDocs = new Set(PREQUAL_DOCUMENTS.map((doc) => doc.documentType))
    const checkedDocuments = Array.isArray(row.checkedDocuments)
      ? row.checkedDocuments.filter(
          (doc): doc is string => typeof doc === 'string' && knownDocs.has(doc),
        )
      : []
    return { input, checkedDocuments, savedAt: row.savedAt }
  } catch {
    return null
  }
}

function money(value: number | null, currency: string): string {
  return value === null ? 'necunoscut' : formatPrice(value, currency)
}

function percent(value: number | null): string {
  return value === null
    ? 'necunoscut'
    : `${value.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%`
}

/** Plain-text printable summary: inputs, arithmetic, checklist, disclaimers. */
export function formatPrequalSummary(input: {
  plan: PrequalInput
  result: PrequalResult
  checkedDocuments: readonly string[]
  printedAt: string
}): string {
  const { plan, result, checkedDocuments, printedAt } = input
  const currency = plan.currency
  const checked = new Set(checkedDocuments)
  const lines = [
    'Planificare pentru credit — rezumat orientativ (HQS Imobiliare)',
    `Generat la ${printedAt}. Toate sumele în ${currency}; nicio conversie valutară.`,
    '',
    `Venit lunar net introdus: ${money(sane(plan.monthlyIncome), currency)}`,
    `Obligații lunare existente: ${money(sane(plan.monthlyDebts), currency)} (raport aritmetic la venit: ${percent(result.currentDtiPercent)})`,
    `Avans disponibil: ${money(sane(plan.downPayment), currency)}`,
    `Prag de îndatorare ales de tine (exemplu editabil, nu criteriu bancar): ${percent(plan.thresholdPercent)}`,
    `Dobândă de exemplu: ${percent(plan.annualRatePercent)} · Perioadă de exemplu: ${plan.loanYears ?? 'necunoscut'} ani`,
    '',
    `Buget lunar pentru o rată nouă, la pragul ales: ${money(result.monthlyPaymentBudget, currency)}`,
    `Credit maxim aritmetic la acest buget: ${money(result.maxLoan, currency)}`,
    `Preț maxim aritmetic (credit + avans cunoscut): ${money(result.maxPrice, currency)}`,
  ]
  if (result.budgetExhausted) {
    lines.push('Obligațiile existente ating deja pragul ales de tine, deci bugetul pentru o rată nouă este zero sau negativ în acest calcul.')
  }
  if (plan.targetPrice !== null) {
    lines.push(
      '',
      `Preț-țintă testat: ${money(sane(plan.targetPrice), currency)}`,
      result.target
        ? `Credit necesar: ${money(result.target.loanNeeded, currency)} · Rată estimată la dobânda de exemplu: ${money(result.target.payment, currency)} · Raport aritmetic (obligații + rată) / venit: ${percent(result.target.dtiPercent)}`
        : 'Creditul necesar nu poate fi calculat fără avansul disponibil.',
    )
  }
  if (result.scenarios.length > 0) {
    lines.push('', 'Scenarii de stres (aceleași date, dobândă mai mare):')
    for (const scenario of result.scenarios) {
      lines.push(
        `- ${scenario.label}: preț maxim aritmetic ${money(scenario.maxPrice, currency)}` +
          (plan.targetPrice !== null
            ? ` · rată la prețul-țintă ${money(scenario.targetPayment, currency)} · raport ${percent(scenario.targetDtiPercent)}`
            : ''),
      )
    }
  }
  if (result.unknowns.length > 0) {
    lines.push('', `Necunoscute, neincluse în calcul: ${result.unknowns.join(', ')}.`)
  }
  lines.push('', 'Pregătirea documentelor (bifat de tine, neverificat de platformă):')
  for (const doc of PREQUAL_DOCUMENTS) {
    lines.push(`[${checked.has(doc.documentType) ? 'x' : ' '}] ${doc.label}`)
  }
  lines.push('', PREQUAL_DISCLAIMER, DOCUMENT_TEMPLATE_DISCLAIMER)
  return lines.join('\n')
}
