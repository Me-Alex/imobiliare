import { describe, expect, it } from 'vitest'
import type { PriceHistoryEntry } from './price-history'
import {
  computeSellerPricingScenarios,
  SELLER_SCENARIO_DISCLAIMER,
} from './seller-pricing-scenarios'
import {
  aggregateListingFeedback,
  type ViewingFeedbackRow,
} from './viewing-feedback'

const HISTORY: PriceHistoryEntry[] = [
  { oldPrice: null, newPrice: 130000, currency: 'EUR', changedAt: '2026-11-01T00:00:00Z', source: 'initial' },
  { oldPrice: 130000, newPrice: 125000, currency: 'EUR', changedAt: '2026-11-20T00:00:00Z', source: 'update' },
  { oldPrice: 125000, newPrice: 120000, currency: 'EUR', changedAt: '2026-12-10T00:00:00Z', source: 'update' },
  { oldPrice: 600000, newPrice: 120000, currency: 'EUR', oldCurrency: 'RON', changedAt: '2026-12-15T00:00:00Z', source: 'update' },
]

function feedbackRows(count: number): ViewingFeedbackRow[] {
  return Array.from({ length: count }, () => ({
    status: 'COMPLETED',
    rating: 3,
    would_proceed: false,
    feedback_price_rating: 2,
    feedback_tags: ['pret-mare'],
  }))
}

describe('computeSellerPricingScenarios (Phase 93)', () => {
  it('scenarios are arithmetic at user-chosen percents, sorted and labelled', () => {
    const result = computeSellerPricingScenarios({
      currentPrice: 120000, currency: 'EUR', areaSqm: 60,
      percents: [0, -10, -5], priceHistory: HISTORY, feedback: null,
    })
    expect(result.scenarios.map((s) => s.percent)).toEqual([-10, -5, 0])
    expect(result.scenarios[0]?.price).toBe(108000)
    expect(result.scenarios[0]?.pricePerSqm).toBe(1800)
    expect(result.scenarios[0]?.label).toContain('Scenariu -10%')
    expect(result.scenarios[2]?.label).toContain('prețul actual')
  })

  it('recorded drops exclude baseline and currency switches (counted)', () => {
    const result = computeSellerPricingScenarios({
      currentPrice: 120000, currency: 'EUR', areaSqm: null,
      percents: [-5], priceHistory: HISTORY, feedback: null,
    })
    expect(result.context.historyAvailable).toBe(true)
    expect(result.context.drops).toHaveLength(2)
    expect(result.context.currencySwitchesExcluded).toBe(1)
    expect(result.context.firstRecordedPrice).toBe(130000)
    expect(result.context.changeFromFirstRecordedPercent).toBeCloseTo(-7.69, 1)
    expect(result.scenarios[0]?.vsFirstRecordedPercent).toBeCloseTo(-12.3, 1)
  })

  it('null history means unavailable, never zero drops', () => {
    const result = computeSellerPricingScenarios({
      currentPrice: 120000, currency: 'EUR', areaSqm: null,
      percents: [-5], priceHistory: null, feedback: null,
    })
    expect(result.context.historyAvailable).toBe(false)
    expect(result.context.firstRecordedPrice).toBeNull()
    expect(result.scenarios[0]?.vsFirstRecordedPercent).toBeNull()
  })

  it('feedback below the floor: n= shown, averages and tags withheld', () => {
    const feedback = aggregateListingFeedback(feedbackRows(2))
    const result = computeSellerPricingScenarios({
      currentPrice: 120000, currency: 'EUR', areaSqm: null,
      percents: [-5], priceHistory: [], feedback,
    })
    expect(result.context.feedback.responses).toBe(2)
    expect(result.context.feedback.sufficient).toBe(false)
    expect(result.context.feedback.priceValueAverage).toBeNull()
    expect(result.context.feedback.priceTooHighTags).toBeNull()
  })

  it('feedback at/above the floor: price signal with n=', () => {
    const feedback = aggregateListingFeedback(feedbackRows(4))
    const result = computeSellerPricingScenarios({
      currentPrice: 120000, currency: 'EUR', areaSqm: null,
      percents: [-5], priceHistory: [], feedback,
    })
    expect(result.context.feedback.sufficient).toBe(true)
    expect(result.context.feedback.priceValueAverage).toBe(2)
    expect(result.context.feedback.priceValueN).toBe(4)
    expect(result.context.feedback.priceTooHighTags).toBe(4)
    expect(result.context.feedback.priceFairTags).toBe(0)
  })

  it('invalid, duplicate and out-of-band percents are rejected, not clamped', () => {
    const result = computeSellerPricingScenarios({
      currentPrice: 120000, currency: 'EUR', areaSqm: null,
      percents: [-5, -5, -80, 200, Number.NaN], priceHistory: [], feedback: null,
    })
    expect(result.scenarios.map((s) => s.percent)).toEqual([-5])
    expect(result.rejectedPercents).toEqual([-5, -80, 200])
  })

  it('no current price: no scenarios, context still honest', () => {
    const result = computeSellerPricingScenarios({
      currentPrice: null, currency: 'EUR', areaSqm: 60,
      percents: [-5], priceHistory: HISTORY, feedback: null,
    })
    expect(result.scenarios).toEqual([])
    expect(result.context.drops).toHaveLength(2)
  })

  it('disclaimer denies predictions and recommendations', () => {
    expect(SELLER_SCENARIO_DISCLAIMER).toContain('nu predicții')
    expect(SELLER_SCENARIO_DISCLAIMER).toContain('nu recomandăm un preț')
  })
})
