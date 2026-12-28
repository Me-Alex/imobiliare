import { describe, expect, it } from 'vitest'
import {
  isPriceHistoryMissingError,
  lastChangeSummariesByProperty,
  normalizePriceHistory,
  priceChangePercent,
  priceHistoryEntryFromRow,
  recentPriceCut,
  summarizePriceHistory,
  type PriceHistoryEntry,
} from './price-history'

const entry = (patch: Partial<PriceHistoryEntry>): PriceHistoryEntry => ({
  oldPrice: 120000,
  newPrice: 115000,
  currency: 'EUR',
  oldCurrency: null,
  changedAt: '2026-12-20T10:00:00.000Z',
  source: 'update',
  ...patch,
})

describe('priceChangePercent', () => {
  it('computes signed percent for cuts and rises', () => {
    expect(priceChangePercent(120000, 115000)).toBeCloseTo(-4.1667, 3)
    expect(priceChangePercent(100000, 110000)).toBeCloseTo(10, 10)
    expect(priceChangePercent(100000, 100000)).toBe(0)
  })

  it('refuses to state a percent without a positive old price', () => {
    expect(priceChangePercent(null, 115000)).toBeNull()
    expect(priceChangePercent(undefined, 115000)).toBeNull()
    expect(priceChangePercent(0, 115000)).toBeNull()
    expect(priceChangePercent(-5, 115000)).toBeNull()
  })

  it('refuses a percent across a currency switch', () => {
    expect(priceChangePercent(120000, 115000, 'EUR', 'RON')).toBeNull()
    expect(priceChangePercent(120000, 115000, 'EUR', 'EUR')).toBeCloseTo(-4.1667, 3)
    expect(priceChangePercent(120000, 115000, null, 'EUR')).toBeCloseTo(-4.1667, 3)
  })
})

describe('priceHistoryEntryFromRow / normalizePriceHistory', () => {
  it('maps snake_case rows, numeric strings included', () => {
    expect(
      priceHistoryEntryFromRow({
        id: 'h1',
        property_id: 'p1',
        old_price: '120000',
        new_price: 115000,
        currency: 'EUR',
        old_currency: null,
        changed_at: '2026-12-20T10:00:00Z',
        source: 'admin',
      }),
    ).toEqual({
      id: 'h1',
      oldPrice: 120000,
      newPrice: 115000,
      currency: 'EUR',
      oldCurrency: null,
      changedAt: '2026-12-20T10:00:00Z',
      source: 'admin',
    })
  })

  it('drops rows that cannot be shown honestly and bounds the read', () => {
    const rows = [
      { old_price: null, new_price: 100, currency: 'EUR', changed_at: '2026-01-01T00:00:00Z', source: 'initial' },
      { old_price: 100, new_price: 'x', currency: 'EUR', changed_at: '2026-02-01T00:00:00Z', source: 'update' },
      { old_price: 100, new_price: 90, currency: 'EUR', changed_at: 'not-a-date', source: 'update' },
      { old_price: 100, new_price: 95, currency: 'EUR', changed_at: '2026-03-01T00:00:00Z', source: 'update' },
      { old_price: 95, new_price: 90, currency: 'EUR', changed_at: '2026-04-01T00:00:00Z', source: 'bogus' },
    ]
    const normalized = normalizePriceHistory(rows, 2)
    expect(normalized).toHaveLength(2)
    expect(normalized[0]?.newPrice).toBe(90)
    expect(normalized[0]?.source).toBe('update')
    expect(normalized[1]?.newPrice).toBe(95)
    expect(normalizePriceHistory(null)).toEqual([])
    expect(normalizePriceHistory('nope')).toEqual([])
  })
})

describe('summarizePriceHistory', () => {
  it('only-initial history: recording start known, no change claimed', () => {
    const summary = summarizePriceHistory([
      entry({ oldPrice: null, newPrice: 120000, source: 'initial', changedAt: '2026-11-01T00:00:00Z' }),
    ])
    expect(summary.onlyInitial).toBe(true)
    expect(summary.changeCount).toBe(0)
    expect(summary.recordingSince).toBe('2026-11-01T00:00:00Z')
    expect(summary.lastChange).toBeNull()
  })

  it('empty history stays empty (pre-migration / demo / D1 legacy)', () => {
    const summary = summarizePriceHistory([])
    expect(summary.onlyInitial).toBe(false)
    expect(summary.recordingSince).toBeNull()
    expect(summary.lastChange).toBeNull()
  })

  it('picks the newest change regardless of input order', () => {
    const summary = summarizePriceHistory([
      entry({ oldPrice: null, newPrice: 130000, source: 'initial', changedAt: '2026-10-01T00:00:00Z' }),
      entry({ oldPrice: 130000, newPrice: 120000, changedAt: '2026-11-01T00:00:00Z' }),
      entry({ oldPrice: 120000, newPrice: 115000, changedAt: '2026-12-20T00:00:00Z', source: 'admin' }),
    ])
    expect(summary.changeCount).toBe(2)
    expect(summary.onlyInitial).toBe(false)
    expect(summary.recordingSince).toBe('2026-10-01T00:00:00Z')
    expect(summary.lastChange?.previousPrice).toBe(120000)
    expect(summary.lastChange?.newPrice).toBe(115000)
    expect(summary.lastChange?.priceLastChangeAt).toBe('2026-12-20T00:00:00Z')
    expect(summary.lastChange?.priceChangePercent).toBeCloseTo(-4.1667, 3)
  })

  it('does not claim a recording start when the baseline is outside the bounded read', () => {
    const summary = summarizePriceHistory([
      entry({ changedAt: '2026-12-20T00:00:00Z' }),
      entry({ oldPrice: 130000, newPrice: 120000, changedAt: '2026-11-01T00:00:00Z' }),
    ])
    expect(summary.recordingSince).toBeNull()
    expect(summary.onlyInitial).toBe(false)
  })
})

describe('lastChangeSummariesByProperty', () => {
  it('keeps the first (newest) change per property and skips initial rows', () => {
    const summaries = lastChangeSummariesByProperty([
      { property_id: 'a', old_price: 120000, new_price: 115000, currency: 'EUR', changed_at: '2026-12-20T00:00:00Z', source: 'update' },
      { property_id: 'a', old_price: 130000, new_price: 120000, currency: 'EUR', changed_at: '2026-11-01T00:00:00Z', source: 'update' },
      { property_id: 'b', old_price: null, new_price: 90000, currency: 'EUR', changed_at: '2026-10-01T00:00:00Z', source: 'initial' },
      { property_id: 'c', old_price: 500000, new_price: 480000, currency: 'RON', old_currency: 'EUR', changed_at: '2026-12-01T00:00:00Z', source: 'import' },
      { old_price: 1, new_price: 2, currency: 'EUR', changed_at: '2026-12-01T00:00:00Z', source: 'update' },
    ])
    expect(summaries.get('a')?.previousPrice).toBe(120000)
    expect(summaries.has('b')).toBe(false)
    expect(summaries.get('c')?.previousCurrency).toBe('EUR')
    expect(summaries.get('c')?.priceChangePercent).toBeNull()
    expect(lastChangeSummariesByProperty(null).size).toBe(0)
  })
})

describe('recentPriceCut', () => {
  const now = new Date('2026-12-28T12:00:00Z')
  const cut = {
    priceLastChangeAt: '2026-12-20T12:00:00Z',
    previousPrice: 120000,
    previousCurrency: 'EUR',
    priceChangePercent: -4.17,
  }

  it('reports a cut inside the window', () => {
    expect(recentPriceCut(cut, now)).toEqual({
      changedAt: '2026-12-20T12:00:00Z',
      previousPrice: 120000,
      percent: -4.17,
      daysAgo: 8,
    })
  })

  it('ignores rises, old cuts, and missing summaries', () => {
    expect(recentPriceCut({ ...cut, priceChangePercent: 3 }, now)).toBeNull()
    expect(recentPriceCut({ ...cut, priceChangePercent: null }, now)).toBeNull()
    expect(recentPriceCut({ ...cut, priceLastChangeAt: '2026-10-01T12:00:00Z' }, now)).toBeNull()
    expect(recentPriceCut(null, now)).toBeNull()
    expect(recentPriceCut(undefined, now)).toBeNull()
    expect(recentPriceCut({}, now)).toBeNull()
  })
})

describe('isPriceHistoryMissingError', () => {
  it('detects the pre-migration table-missing shapes', () => {
    expect(
      isPriceHistoryMissingError({
        code: 'PGRST205',
        message: "Could not find the table 'public.property_price_history' in the schema cache",
      }),
    ).toBe(true)
    expect(
      isPriceHistoryMissingError({
        code: '42P01',
        message: 'relation "public.property_price_history" does not exist',
      }),
    ).toBe(true)
  })

  it('does not swallow unrelated errors', () => {
    expect(isPriceHistoryMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(
      isPriceHistoryMissingError({ code: '42P01', message: 'relation "public.properties" does not exist' }),
    ).toBe(false)
    expect(isPriceHistoryMissingError(null)).toBe(false)
  })
})
