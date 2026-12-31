import { describe, expect, it } from 'vitest'
import {
  BUYER_PLAN_DISCLAIMER,
  computeBuyerPlan,
  EMPTY_BUYER_PLAN,
  formatBuyerPlanSummary,
  parseSavedBuyerPlan,
  type BuyerPlanInput,
} from './buyer-plan'

const COMPLETE: BuyerPlanInput = {
  ...EMPTY_BUYER_PLAN,
  monthlyIncome: 3000,
  monthlyDebts: 0,
  cashAvailable: 40000,
  askingPrice: 120000,
  offerPrice: 115000,
  areaSqm: 60,
  commissionPercent: 2,
  notary: 1500,
  landBook: 300,
  evaluation: 400,
  bankFees: 500,
  insuranceUpfront: 200,
  otherUpfront: 0,
  downPaymentPercent: 20,
  monthlyCosts: 150,
  insuranceMonthly: 30,
  otherMonthly: 0,
}

describe('computeBuyerPlan (Phase 92)', () => {
  it('empty plan: everything unknown, no invented totals', () => {
    const result = computeBuyerPlan({ ...EMPTY_BUYER_PLAN, thresholdPercent: null, annualRatePercent: null, loanYears: null })
    expect(result.price).toBeNull()
    expect(result.sections).toEqual({ budget: 'unknown', upfront: 'unknown', monthly: 'unknown' })
    expect(result.acquisition.knownTotal).toBeNull()
    expect(result.monthly.knownTotal).toBeNull()
    expect(result.cashCheck.gap).toBeNull()
    expect(result.priceVsMax.withinMax).toBeNull()
    expect(result.unknowns.length).toBeGreaterThan(3)
  })

  it('complete plan: sections complete, surplus claimable, unknowns empty', () => {
    const result = computeBuyerPlan(COMPLETE)
    expect(result.sections).toEqual({ budget: 'complete', upfront: 'complete', monthly: 'complete' })
    expect(result.unknowns).toEqual([])
    expect(result.price).toBe(115000)
    // Cash to close = 20% of 115000 + fees (2300+1500+300+400+500+200).
    expect(result.cashCheck.knownCashToClose).toBe(23000 + 5200)
    expect(result.cashCheck.gap).toBe(40000 - 28200)
    expect(result.cashCheck.surplusClaimable).toBe(true)
    expect(result.monthly.knownTotal).not.toBeNull()
    expect(result.monthlyVsBudget.delta).not.toBeNull()
  })

  it('partial upfront costs: total labelled partial, surplus NOT claimable', () => {
    const result = computeBuyerPlan({ ...COMPLETE, notary: null, evaluation: null })
    expect(result.sections.upfront).toBe('partial')
    expect(result.acquisition.isPartial).toBe(true)
    expect(result.cashCheck.needIsPartial).toBe(true)
    expect(result.cashCheck.gap).toBeGreaterThan(0)
    expect(result.cashCheck.surplusClaimable).toBe(false)
    expect(result.unknowns).toContain('Taxe notariale')
  })

  it('shortfall against known costs is stated even when partial', () => {
    const result = computeBuyerPlan({ ...COMPLETE, cashAvailable: 10000, notary: null })
    expect(result.cashCheck.gap).toBeLessThan(0)
    const summary = formatBuyerPlanSummary({
      plan: { ...COMPLETE, cashAvailable: 10000, notary: null },
      result,
      printedAt: '2026-12-31',
    })
    expect(summary).toContain('Lipsesc cel puțin')
    expect(summary).toContain('parțial')
  })

  it('price vs arithmetic max uses the same price on both sides', () => {
    const rich = computeBuyerPlan({ ...COMPLETE, monthlyIncome: 10000 })
    expect(rich.priceVsMax.withinMax).toBe(true)
    const tight = computeBuyerPlan({ ...COMPLETE, monthlyIncome: 800, cashAvailable: 5000 })
    expect(tight.priceVsMax.withinMax).toBe(false)
    expect(tight.priceVsMax.delta).toBeGreaterThan(0)
  })

  it('unknown monthly costs keep monthly total partial, never zero-filled', () => {
    const result = computeBuyerPlan({ ...COMPLETE, monthlyCosts: null })
    expect(result.sections.monthly).toBe('partial')
    expect(result.monthly.isPartial).toBe(true)
    expect(result.unknowns).toContain('Întreținere + utilități')
  })

  it('disclaimer denies pre-approval and states browser-local saving', () => {
    expect(BUYER_PLAN_DISCLAIMER).toContain('nu este o preaprobare')
    expect(BUYER_PLAN_DISCLAIMER).toContain('doar în browserul acestui dispozitiv')
  })
})

describe('saved buyer plan parsing (Phase 92)', () => {
  it('round-trips a valid plan', () => {
    const raw = JSON.stringify({ input: COMPLETE, savedAt: '2026-12-31T00:00:00Z' })
    const parsed = parseSavedBuyerPlan(raw)
    expect(parsed?.input.monthlyIncome).toBe(3000)
    expect(parsed?.input.offerPrice).toBe(115000)
    expect(parsed?.input.commissionPercent).toBe(2)
  })

  it('out-of-range and non-numeric stored values become unknown, not trusted', () => {
    const raw = JSON.stringify({
      input: { ...COMPLETE, monthlyIncome: -5, offerPrice: '115000', downPaymentPercent: 500 },
      savedAt: '2026-12-31T00:00:00Z',
    })
    const parsed = parseSavedBuyerPlan(raw)
    expect(parsed?.input.monthlyIncome).toBeNull()
    expect(parsed?.input.offerPrice).toBeNull()
    expect(parsed?.input.downPaymentPercent).toBeNull()
  })

  it('rejects garbage, missing savedAt and missing input', () => {
    expect(parseSavedBuyerPlan(null)).toBeNull()
    expect(parseSavedBuyerPlan('not json')).toBeNull()
    expect(parseSavedBuyerPlan(JSON.stringify({ input: COMPLETE }))).toBeNull()
    expect(parseSavedBuyerPlan(JSON.stringify({ savedAt: '2026-12-31' }))).toBeNull()
  })
})
