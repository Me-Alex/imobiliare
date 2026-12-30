import { describe, expect, it } from 'vitest'
import {
  aggregateOffers,
  formatOfferRatio,
  OFFER_ACCEPTANCE_FLOOR,
  OFFER_MEDIAN_FLOOR,
  type OfferAnalyticsRow,
} from './offer-analytics'

let seq = 0
function row(overrides: Partial<OfferAnalyticsRow> = {}): OfferAnalyticsRow {
  seq += 1
  return {
    id: `offer-${seq}`,
    property_id: 'prop-1',
    deal_id: `deal-${seq}`,
    parent_offer_id: null,
    offer_kind: 'OFFER',
    offer_price: 95000,
    list_price: 100000,
    currency: 'EUR',
    status: 'SUBMITTED',
    created_at: `2026-12-${String((seq % 28) + 1).padStart(2, '0')}T10:00:00Z`,
    ...overrides,
  }
}

/** n separate deals, first buyer offers at the given ratios. */
function dealsAt(ratios: number[], status = 'REJECTED'): OfferAnalyticsRow[] {
  return ratios.map((ratio) => row({ offer_price: ratio * 100000, status }))
}

describe('aggregateOffers ratio distribution', () => {
  it('shows no median below the floor, but counts and buckets stay factual', () => {
    const result = aggregateOffers(dealsAt([0.9, 0.95, 1]))
    expect(result.ratioSample).toBe(3)
    expect(result.medianRatio).toBeNull()
    expect(result.ratioQ1).toBeNull()
    expect(result.buckets.map((bucket) => bucket.count)).toEqual([0, 0, 1, 1, 1])
    expect(result.buckets[4]?.share).toBeCloseTo(1 / 3)
  })

  it('computes median and quartiles once floors are met', () => {
    const result = aggregateOffers(
      dealsAt([0.8, 0.85, 0.9, 0.92, 0.95, 0.97, 1, 1.02]),
    )
    expect(result.ratioSample).toBe(8)
    expect(result.medianRatio).toBeCloseTo(0.935)
    expect(result.ratioQ1).toBeCloseTo(0.8875)
    expect(result.ratioQ3).toBeCloseTo(0.9775)
    expect(result.buckets.map((bucket) => bucket.count)).toEqual([1, 1, 2, 2, 2])
  })

  it('counts only the first buyer offer per deal in the distribution', () => {
    const rows = [
      row({ deal_id: 'd1', offer_price: 80000, status: 'COUNTERED', created_at: '2026-12-01T10:00:00Z' }),
      row({ deal_id: 'd1', offer_price: 90000, status: 'COUNTERED', created_at: '2026-12-02T10:00:00Z' }),
      row({ deal_id: 'd1', offer_price: 99000, status: 'ACCEPTED', created_at: '2026-12-03T10:00:00Z' }),
    ]
    const result = aggregateOffers(rows)
    expect(result.deals).toBe(1)
    expect(result.buyerOffers).toBe(3)
    expect(result.revisions).toBe(2)
    expect(result.ratioSample).toBe(1)
    expect(result.buckets[0]?.count).toBe(1) // the 80% first offer, not the revisions
  })

  it('keeps counter-offers out of the buyer distribution, median separate', () => {
    const counters = Array.from({ length: OFFER_MEDIAN_FLOOR }, () =>
      row({ offer_kind: 'COUNTER_OFFER', offer_price: 98000, status: 'REJECTED' }),
    )
    const result = aggregateOffers([...dealsAt([0.9]), ...counters])
    expect(result.buyerOffers).toBe(1)
    expect(result.counterOffers).toBe(OFFER_MEDIAN_FLOOR)
    expect(result.ratioSample).toBe(1)
    expect(result.medianCounterRatio).toBeCloseTo(0.98)
  })

  it('excludes unusable prices from ratios and counts the exclusion', () => {
    const result = aggregateOffers([
      row({ offer_price: 0 }),
      row({ list_price: null }),
      row({ offer_price: 'nu-i numar' }),
      row({ offer_price: 500000 }), // ratio 5: data error, not an offer
      row({ offer_price: '92000' }), // numeric strings from PostgREST count
    ])
    expect(result.ratioSample).toBe(1)
    expect(result.excludedFromRatios).toBe(4)
    expect(result.buyerOffers).toBe(5) // outcomes still count every offer
  })
})

describe('aggregateOffers outcomes and acceptance', () => {
  it('counts outcomes over all buyer offers, unknown statuses as OTHER', () => {
    const result = aggregateOffers([
      row({ status: 'SUBMITTED' }),
      row({ status: 'accepted' }),
      row({ status: 'WITHDRAWN' }),
      row({ status: 'WHATEVER' }),
      row({ status: null }),
    ])
    expect(result.outcomes.SUBMITTED).toBe(1)
    expect(result.outcomes.ACCEPTED).toBe(1)
    expect(result.outcomes.WITHDRAWN).toBe(1)
    expect(result.outcomes.OTHER).toBe(2)
  })

  it('does not let superseded auto-rejections distort acceptance', () => {
    // One deal: winner accepted, two open offers auto-rejected by the
    // RPC. Per-offer math would say 1/3; deal-level says 1 of 1 closed.
    const rows = [
      row({ deal_id: 'd1', status: 'ACCEPTED' }),
      row({ deal_id: 'd1', status: 'REJECTED' }),
      row({ deal_id: 'd1', status: 'REJECTED' }),
    ]
    const result = aggregateOffers(rows)
    expect(result.closedDeals).toBe(1)
    expect(result.acceptedDeals).toBe(1)
    expect(result.acceptanceShare).toBeNull() // below floor: counts only
  })

  it('shows the acceptance share only at the denominator floor', () => {
    const closed = [
      ...Array.from({ length: 3 }, () => row({ status: 'ACCEPTED' })),
      ...Array.from({ length: OFFER_ACCEPTANCE_FLOOR - 3 }, () => row({ status: 'WITHDRAWN' })),
    ]
    const atFloor = aggregateOffers(closed)
    expect(atFloor.closedDeals).toBe(OFFER_ACCEPTANCE_FLOOR)
    expect(atFloor.acceptanceShare).toBeCloseTo(3 / OFFER_ACCEPTANCE_FLOOR)

    const belowFloor = aggregateOffers(closed.slice(1))
    expect(belowFloor.acceptanceShare).toBeNull()
    expect(belowFloor.acceptedDeals).toBe(2)
  })

  it('an accepted counter-offer closes the deal as accepted', () => {
    const rows = [
      row({ deal_id: 'd1', status: 'COUNTERED', offer_price: 90000 }),
      row({ deal_id: 'd1', offer_kind: 'COUNTER_OFFER', status: 'ACCEPTED', offer_price: 96000 }),
    ]
    const result = aggregateOffers(rows)
    expect(result.closedDeals).toBe(1)
    expect(result.acceptedDeals).toBe(1)
    expect(result.openDeals).toBe(0)
    expect(result.acceptedSample).toBe(1)
    expect(result.medianAcceptedRatio).toBeNull() // floored
  })

  it('open and unknown-status deals stay out of the denominator', () => {
    const result = aggregateOffers([
      row({ status: 'SUBMITTED' }),
      row({ status: 'MYSTERY' }),
      row({ status: 'EXPIRED' }),
    ])
    expect(result.openDeals).toBe(2)
    expect(result.closedDeals).toBe(1)
    expect(result.acceptedDeals).toBe(0)
  })

  it('counter-only deals never enter the acceptance denominator', () => {
    const result = aggregateOffers([
      row({ deal_id: 'd1', offer_kind: 'COUNTER_OFFER', status: 'ACCEPTED' }),
    ])
    expect(result.deals).toBe(0)
    expect(result.closedDeals).toBe(0)
    expect(result.acceptanceShare).toBeNull()
  })

  it('median accepted ratio appears only with enough accepted rows', () => {
    const rows = Array.from({ length: OFFER_MEDIAN_FLOOR }, (_, index) =>
      row({ status: 'ACCEPTED', offer_price: 90000 + index * 1000 }),
    )
    const result = aggregateOffers(rows)
    expect(result.acceptedSample).toBe(OFFER_MEDIAN_FLOOR)
    expect(result.medianAcceptedRatio).toBeCloseTo(0.92)
  })
})

describe('aggregateOffers scoping', () => {
  it('scopes to one listing and excludes demo listings from portfolios', () => {
    const rows = [
      row({ property_id: 'prop-1' }),
      row({ property_id: 'prop-2' }),
      row({ property_id: 'demo-1' }),
    ]
    expect(aggregateOffers(rows, { propertyId: 'prop-1' }).totalRows).toBe(1)
    const portfolio = aggregateOffers(rows, {
      excludedPropertyIds: new Set(['demo-1']),
    })
    expect(portfolio.totalRows).toBe(2)
  })

  it('empty input is an explicit zero state, not NaN shares', () => {
    const result = aggregateOffers([])
    expect(result.totalRows).toBe(0)
    expect(result.medianRatio).toBeNull()
    expect(result.acceptanceShare).toBeNull()
    expect(result.buckets.every((bucket) => bucket.share === null)).toBe(true)
  })

  it('formats ratios in Romanian locale', () => {
    expect(formatOfferRatio(0.925)).toBe('92,5%')
    expect(formatOfferRatio(1)).toBe('100%')
  })
})
