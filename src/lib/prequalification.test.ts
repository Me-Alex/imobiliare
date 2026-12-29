import { describe, expect, it } from 'vitest'
import { monthlyPaymentForLoan, mortgageEstimate } from './listing-trust'
import {
  buildPrequalUrl,
  computePrequal,
  EMPTY_PREQUAL_INPUT,
  formatPrequalSummary,
  maxLoanForPayment,
  parsePrequalParams,
  parseSavedPrequalPlan,
  PREQUAL_DISCLAIMER,
  PREQUAL_DOCUMENTS,
  serializePrequalParams,
  type PrequalInput,
} from './prequalification'

const base: PrequalInput = {
  ...EMPTY_PREQUAL_INPUT,
  monthlyIncome: 2000,
  monthlyDebts: 200,
  downPayment: 30000,
  targetPrice: 150000,
}

describe('maxLoanForPayment', () => {
  it('is the inverse of monthlyPaymentForLoan', () => {
    const loan = maxLoanForPayment(600, 25, 5.5)!
    expect(monthlyPaymentForLoan(loan, 25, 5.5)).toBeCloseTo(600, 6)
  })
  it('handles zero rate and non-positive budgets', () => {
    expect(maxLoanForPayment(500, 10, 0)).toBe(60000)
    expect(maxLoanForPayment(0, 25, 5.5)).toBe(0)
    expect(maxLoanForPayment(-100, 25, 5.5)).toBe(0)
    expect(maxLoanForPayment(Number.NaN, 25, 5.5)).toBeNull()
  })
  it('agrees with mortgageEstimate at the max price', () => {
    const result = computePrequal(base)
    const estimate = mortgageEstimate({
      price: result.maxPrice!,
      downPaymentPercent: (base.downPayment! / result.maxPrice!) * 100,
      years: 25,
      annualRatePercent: 5.5,
    })!
    expect(estimate.monthlyPayment).toBeCloseTo(result.monthlyPaymentBudget!, 4)
  })
})

describe('computePrequal', () => {
  it('computes budget, max loan/price and arithmetic DTI', () => {
    const result = computePrequal(base)
    expect(result.monthlyPaymentBudget).toBe(600) // 2000×40% − 200
    expect(result.currentDtiPercent).toBe(10)
    expect(result.maxPrice).toBeCloseTo(result.maxLoan! + 30000, 6)
    expect(result.target?.loanNeeded).toBe(120000)
    expect(result.target?.downPaymentSharePercent).toBe(20)
    const payment = monthlyPaymentForLoan(120000, 25, 5.5)!
    expect(result.target?.payment).toBeCloseTo(payment, 6)
    expect(result.target?.dtiPercent).toBeCloseTo(((200 + payment) / 2000) * 100, 6)
    expect(result.unknowns).toEqual([])
  })

  it('keeps unknowns unknown instead of treating empty as 0', () => {
    const result = computePrequal(EMPTY_PREQUAL_INPUT)
    expect(result.monthlyPaymentBudget).toBeNull()
    expect(result.maxLoan).toBeNull()
    expect(result.maxPrice).toBeNull()
    expect(result.unknowns.length).toBe(3) // income, debts, down payment
    // Entering 0 obligations is a statement and computes.
    const zero = computePrequal({ ...base, monthlyDebts: 0 })
    expect(zero.monthlyPaymentBudget).toBe(800)
    expect(zero.currentDtiPercent).toBe(0)
  })

  it('max loan is known while max price stays unknown without a down payment', () => {
    const result = computePrequal({ ...base, downPayment: null })
    expect(result.maxLoan).not.toBeNull()
    expect(result.maxPrice).toBeNull()
    expect(result.target).toBeNull()
  })

  it('flags an exhausted budget without inventing a loan', () => {
    const result = computePrequal({ ...base, monthlyDebts: 900 })
    expect(result.budgetExhausted).toBe(true)
    expect(result.maxLoan).toBe(0)
    expect(result.maxPrice).toBe(30000) // down payment only
  })

  it('stress scenarios raise the rate and shrink the max price', () => {
    const result = computePrequal(base)
    expect(result.scenarios.map((s) => s.ratePercent)).toEqual([5.5, 6.5, 7.5])
    expect(result.scenarios[1]!.maxPrice!).toBeLessThan(result.scenarios[0]!.maxPrice!)
    expect(result.scenarios[2]!.maxPrice!).toBeLessThan(result.scenarios[1]!.maxPrice!)
    expect(result.scenarios[2]!.targetPayment!).toBeGreaterThan(result.scenarios[0]!.targetPayment!)
    expect(result.scenarios[2]!.targetDtiPercent!).toBeGreaterThan(result.scenarios[0]!.targetDtiPercent!)
  })

  it('a down payment covering the target needs no loan', () => {
    const result = computePrequal({ ...base, downPayment: 200000 })
    expect(result.target?.loanNeeded).toBe(0)
    expect(result.target?.payment).toBe(0)
    expect(result.target?.dtiPercent).toBe(10)
  })
})

describe('URL state', () => {
  it('round-trips and omits unknowns', () => {
    const params = serializePrequalParams({ ...base, currency: 'RON' })
    expect(parsePrequalParams(params)).toEqual({ ...base, currency: 'RON' })
    const empty = serializePrequalParams(EMPTY_PREQUAL_INPUT)
    expect(empty.has('venit')).toBe(false)
    expect(empty.has('obligatii')).toBe(false)
    expect(buildPrequalUrl(base)).toContain('#planificare-credit')
  })
  it('rejects out-of-range params', () => {
    const parsed = parsePrequalParams(
      new URLSearchParams('venit=-5&prag-indatorare=400&ani-plan=99&moneda-plan=USD'),
    )
    expect(parsed).toEqual({})
  })
})

describe('saved plan parsing', () => {
  it('validates fields and drops unknown document keys', () => {
    const saved = parseSavedPrequalPlan(
      JSON.stringify({
        input: { ...base, monthlyIncome: 'lots' },
        checkedDocuments: ['income_proof', 'made_up_doc'],
        savedAt: '2026-12-29T00:00:00.000Z',
      }),
    )
    expect(saved?.input.monthlyIncome).toBeNull()
    expect(saved?.input.monthlyDebts).toBe(200)
    expect(saved?.checkedDocuments).toEqual(['income_proof'])
    expect(parseSavedPrequalPlan('not json')).toBeNull()
    expect(parseSavedPrequalPlan(null)).toBeNull()
  })
})

describe('honesty surface', () => {
  it('reuses the Phase 14 credit checklist', () => {
    expect(PREQUAL_DOCUMENTS.map((d) => d.documentType)).toContain('income_proof')
    expect(PREQUAL_DOCUMENTS.length).toBeGreaterThan(5)
  })
  it('summary carries disclaimers and no approval promise', () => {
    const summary = formatPrequalSummary({
      plan: base,
      result: computePrequal(base),
      checkedDocuments: ['income_proof'],
      printedAt: '29 decembrie 2026',
    })
    expect(summary).toContain(PREQUAL_DISCLAIMER)
    expect(summary).toContain('[x] Dovada veniturilor')
    expect(summary).toContain('Scenariu de stres')
    expect(summary.toLowerCase()).not.toContain('eligibil pentru')
    expect(summary.toLowerCase()).not.toContain('aprobat')
  })
})
