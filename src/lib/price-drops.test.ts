import { describe, expect, it } from 'vitest'
import {
  computePriceDrops,
  parsePriceDropWindow,
  priceDropJoinedRowFromRow,
  PRICE_DROP_BOARD_LIMIT,
  type PriceDropJoinedRow,
  type PriceDropListingRow,
} from './price-drops'

const NOW = new Date('2026-12-30T12:00:00.000Z')
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString()

const listing = (patch: Partial<PriceDropListingRow> = {}): PriceDropListingRow => ({
  id: 'p1',
  slug: 'apartament-1',
  title: 'Apartament 1',
  zone: 'Titan',
  transaction: 'SALE',
  status: 'PUBLISHED',
  ...patch,
})

const row = (patch: Partial<PriceDropJoinedRow> = {}): PriceDropJoinedRow => ({
  propertyId: 'p1',
  oldPrice: 100_000,
  newPrice: 90_000,
  currency: 'EUR',
  oldCurrency: null,
  changedAt: daysAgo(5),
  source: 'update',
  listing: listing(),
  ...patch,
})

describe('parsePriceDropWindow', () => {
  it('accepts only 30 and 90, defaulting to 30', () => {
    expect(parsePriceDropWindow('90')).toBe(90)
    expect(parsePriceDropWindow('30')).toBe(30)
    expect(parsePriceDropWindow(['90', '30'])).toBe(90)
    expect(parsePriceDropWindow('365')).toBe(30)
    expect(parsePriceDropWindow(undefined)).toBe(30)
    expect(parsePriceDropWindow('abc')).toBe(30)
  })
})

describe('priceDropJoinedRowFromRow', () => {
  it('maps a history row with its embedded published listing', () => {
    const mapped = priceDropJoinedRowFromRow({
      property_id: 'p1',
      old_price: '100000',
      new_price: 90000,
      currency: 'EUR',
      old_currency: null,
      changed_at: daysAgo(2),
      source: 'update',
      properties: {
        id: 'p1',
        slug: 'apartament-1',
        title: 'Apartament 1',
        zone: 'Titan',
        city: 'București',
        transaction_type: 'SALE',
        status: 'PUBLISHED',
      },
    })
    expect(mapped?.oldPrice).toBe(100_000)
    expect(mapped?.listing?.slug).toBe('apartament-1')
    expect(mapped?.listing?.status).toBe('PUBLISHED')
  })

  it('returns null for unusable rows and keeps a missing listing as null', () => {
    expect(priceDropJoinedRowFromRow(null)).toBeNull()
    expect(priceDropJoinedRowFromRow({ property_id: 'p1' })).toBeNull()
    const noListing = priceDropJoinedRowFromRow({
      property_id: 'p1',
      old_price: 100,
      new_price: 90,
      currency: 'EUR',
      changed_at: daysAgo(1),
      source: 'update',
      properties: null,
    })
    expect(noListing?.listing).toBeNull()
  })
})

describe('computePriceDrops', () => {
  it('states a same-currency drop with percent and amount', () => {
    const board = computePriceDrops([row()], 30, NOW)
    expect(board.totalDrops).toBe(1)
    expect(board.distinctListings).toBe(1)
    expect(board.changesInWindow).toBe(1)
    const drop = board.sections[0]?.drops[0]
    expect(drop?.percent).toBeCloseTo(10)
    expect(drop?.amount).toBe(10_000)
    expect(drop?.currency).toBe('EUR')
    expect(board.windowStart).toBe(daysAgo(30))
    expect(board.windowEnd).toBe(NOW.toISOString())
  })

  it('never counts initial baselines as drops, even backdated into the window', () => {
    const board = computePriceDrops(
      [
        row({ source: 'initial', oldPrice: null, changedAt: daysAgo(3) }),
        // A malformed non-initial row without an old price is not a drop either.
        row({ oldPrice: null, changedAt: daysAgo(2) }),
      ],
      30,
      NOW,
    )
    expect(board.totalDrops).toBe(0)
    expect(board.changesInWindow).toBe(0)
    expect(board.excludedInitial).toBe(2)
  })

  it('excludes currency switches instead of stating a cross-currency drop', () => {
    const board = computePriceDrops(
      [row({ oldPrice: 500_000, newPrice: 90_000, currency: 'EUR', oldCurrency: 'RON' })],
      30,
      NOW,
    )
    expect(board.totalDrops).toBe(0)
    expect(board.changesInWindow).toBe(1)
    expect(board.excludedCurrencySwitch).toBe(1)
  })

  it('excludes demo, unpublished and unknown listings', () => {
    const board = computePriceDrops(
      [
        row({ listing: listing({ isDemo: true }) }),
        row({ listing: listing({ status: 'DRAFT' }) }),
        row({ listing: null }),
      ],
      30,
      NOW,
    )
    expect(board.totalDrops).toBe(0)
    expect(board.excludedListing).toBe(3)
  })

  it('respects the window bounds and drops future-dated rows', () => {
    const rows = [
      row({ changedAt: daysAgo(45) }),
      row({ changedAt: daysAgo(-1) }),
      row({ changedAt: daysAgo(30) }),
    ]
    const board30 = computePriceDrops(rows, 30, NOW)
    expect(board30.totalDrops).toBe(1)
    expect(board30.excludedOutsideWindow).toBe(2)
    const board90 = computePriceDrops(rows, 90, NOW)
    expect(board90.totalDrops).toBe(2)
    expect(board90.excludedOutsideWindow).toBe(1)
  })

  it('counts increases and unchanged prices as changes, not drops', () => {
    const board = computePriceDrops(
      [row({ newPrice: 110_000 }), row({ newPrice: 100_000 }), row({ oldPrice: 0, newPrice: 0 })],
      30,
      NOW,
    )
    expect(board.totalDrops).toBe(0)
    expect(board.changesInWindow).toBe(3)
    expect(board.sections).toEqual([])
  })

  it('keeps sale and rent separate and sorts by percent desc, then newest', () => {
    const rent = listing({ id: 'p2', slug: 'chirie-1', title: 'Chirie 1', transaction: 'RENT' })
    const board = computePriceDrops(
      [
        row({ newPrice: 95_000, changedAt: daysAgo(1) }),
        row({ newPrice: 80_000, changedAt: daysAgo(10) }),
        row({ newPrice: 95_000, changedAt: daysAgo(3) }),
        row({
          propertyId: 'p2',
          oldPrice: 1_000,
          newPrice: 500,
          changedAt: daysAgo(2),
          listing: rent,
        }),
      ],
      30,
      NOW,
    )
    expect(board.sections.map((section) => section.kind)).toEqual(['sale', 'rent'])
    const sale = board.sections[0]
    expect(sale?.totalDrops).toBe(3)
    expect(sale?.distinctListings).toBe(1)
    expect(sale?.drops.map((drop) => drop.percent)).toEqual([
      expect.closeTo(20),
      expect.closeTo(5),
      expect.closeTo(5),
    ])
    // Equal percents: most recent first.
    expect(sale?.drops[1]?.changedAt).toBe(daysAgo(1))
    expect(sale?.drops[2]?.changedAt).toBe(daysAgo(3))
    expect(board.totalDrops).toBe(4)
    expect(board.distinctListings).toBe(2)
  })

  it('caps rows shown per section but keeps the full count', () => {
    const rows = Array.from({ length: PRICE_DROP_BOARD_LIMIT + 5 }, (_, i) =>
      row({
        propertyId: `p${i}`,
        listing: listing({ id: `p${i}`, slug: `apartament-${i}`, title: `Apartament ${i}` }),
        changedAt: daysAgo(1 + (i % 20)),
      }),
    )
    const board = computePriceDrops(rows, 30, NOW)
    expect(board.sections[0]?.drops).toHaveLength(PRICE_DROP_BOARD_LIMIT)
    expect(board.sections[0]?.totalDrops).toBe(PRICE_DROP_BOARD_LIMIT + 5)
    expect(board.totalDrops).toBe(PRICE_DROP_BOARD_LIMIT + 5)
  })

  it('is honestly empty with no rows', () => {
    const board = computePriceDrops([], 90, NOW)
    expect(board.totalDrops).toBe(0)
    expect(board.changesInWindow).toBe(0)
    expect(board.sections).toEqual([])
  })
})
