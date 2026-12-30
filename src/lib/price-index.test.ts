import { describe, expect, it } from 'vitest'
import {
  computeZonePriceIndex,
  priceIndexHistoryRowFromRow,
  type PriceIndexHistoryRow,
  type PriceIndexListingRow,
} from './price-index'

const NOW = new Date('2026-12-30T00:00:00Z')

const listing = (patch: Partial<PriceIndexListingRow>): PriceIndexListingRow => ({
  id: 'p1',
  zone: 'Floreasca',
  transaction: 'sale',
  areaSqm: 100,
  status: 'PUBLISHED',
  ...patch,
})

const change = (patch: Partial<PriceIndexHistoryRow>): PriceIndexHistoryRow => ({
  propertyId: 'p1',
  newPrice: 200_000,
  currency: 'EUR',
  changedAt: '2026-01-15T10:00:00Z',
  source: 'update',
  ...patch,
})

/** Three sale listings in one zone, each changing price in January. */
function threeSales() {
  const listings = [
    listing({ id: 'a' }),
    listing({ id: 'b' }),
    listing({ id: 'c' }),
  ]
  const rows = [
    change({ propertyId: 'a', newPrice: 100_000 }), // 1000 €/m²
    change({ propertyId: 'b', newPrice: 200_000 }), // 2000 €/m²
    change({ propertyId: 'c', newPrice: 300_000 }), // 3000 €/m²
  ]
  return { listings, rows }
}

describe('computeZonePriceIndex', () => {
  it('builds a sale €/m² median point with n= and base index 100', () => {
    const { listings, rows } = threeSales()
    const result = computeZonePriceIndex(listings, rows, NOW)
    expect(result.zones).toHaveLength(1)
    const sale = result.zones[0]?.sale
    expect(sale?.points).toHaveLength(1)
    expect(sale?.points[0]).toMatchObject({
      month: '2026-01',
      sample: 3,
      recordingsInMonth: 3,
      medianValue: 2000,
      index: 100,
      sufficient: true,
    })
    expect(sale?.baseMonth).toBe('2026-01')
    expect(result.recordingsUsed).toBe(3)
  })

  it('excludes initial baselines so backdated prices never become history', () => {
    const { listings, rows } = threeSales()
    const withInitial = [
      ...rows,
      change({ propertyId: 'a', source: 'initial', newPrice: 50_000, changedAt: '2020-05-01T00:00:00Z' }),
      change({ propertyId: 'b', source: 'initial', newPrice: 60_000, changedAt: '2021-05-01T00:00:00Z' }),
    ]
    const result = computeZonePriceIndex(listings, withInitial, NOW)
    expect(result.excludedInitial).toBe(2)
    expect(result.firstRecordedMonth).toBe('2026-01')
    expect(result.zones[0]?.sale?.points[0]?.medianValue).toBe(2000)
  })

  it('carries the recorded price in force across a month with no recordings, labelled as a gap', () => {
    const { listings, rows } = threeSales()
    const later = change({ propertyId: 'b', newPrice: 220_000, changedAt: '2026-03-10T10:00:00Z' })
    const sale = computeZonePriceIndex(listings, [...rows, later], NOW).zones[0]?.sale
    expect(sale?.points.map((p) => p.month)).toEqual(['2026-01', '2026-02', '2026-03'])
    // February: no new recordings, January prices still in force.
    expect(sale?.points[1]).toMatchObject({ recordingsInMonth: 0, sample: 3, medianValue: 2000, index: 100 })
    // March: median moves to 2200 €/m².
    expect(sale?.points[2]).toMatchObject({ recordingsInMonth: 1, medianValue: 2200 })
    expect(sale?.points[2]?.index).toBeCloseTo(110)
    expect(sale?.points[2]?.changePercentVsPreviousPoint).toBeCloseTo(10)
    expect(sale?.points[2]?.monthsSincePreviousPoint).toBe(1)
  })

  it('never extends the series before the first or after the last recording', () => {
    const { listings, rows } = threeSales()
    const sale = computeZonePriceIndex(listings, rows, NOW).zones[0]?.sale
    expect(sale?.firstRecordedMonth).toBe('2026-01')
    expect(sale?.lastRecordedMonth).toBe('2026-01')
    expect(sale?.points).toHaveLength(1)
  })

  it('shows insufficient state below the floor: n= kept, median and index null', () => {
    const listings = [listing({ id: 'a' }), listing({ id: 'b' })]
    const rows = [change({ propertyId: 'a' }), change({ propertyId: 'b' })]
    const sale = computeZonePriceIndex(listings, rows, NOW).zones[0]?.sale
    expect(sale?.points[0]).toMatchObject({
      sample: 2,
      medianValue: null,
      index: null,
      sufficient: false,
    })
    expect(sale?.baseMonth).toBeNull()
  })

  it('bases the index at the first sufficient point, not the first month', () => {
    const { listings, rows } = threeSales()
    // Only a+b record in January; c joins in February.
    const staggered = [
      rows[0]!,
      rows[1]!,
      change({ propertyId: 'c', newPrice: 300_000, changedAt: '2026-02-05T10:00:00Z' }),
      change({ propertyId: 'b', newPrice: 240_000, changedAt: '2026-03-05T10:00:00Z' }),
    ]
    const sale = computeZonePriceIndex(listings, staggered, NOW).zones[0]?.sale
    expect(sale?.points[0]).toMatchObject({ sample: 2, sufficient: false, index: null })
    expect(sale?.points[1]).toMatchObject({ sample: 3, medianValue: 2000, index: 100 })
    expect(sale?.baseMonth).toBe('2026-02')
    expect(sale?.points[2]?.index).toBeCloseTo(120)
    expect(sale?.points[2]?.changePercentVsPreviousPoint).toBeCloseTo(20)
  })

  it('counts a listing once per point using its latest recording in force', () => {
    const { listings, rows } = threeSales()
    const extra = [
      change({ propertyId: 'b', newPrice: 210_000, changedAt: '2026-01-20T10:00:00Z' }),
      change({ propertyId: 'b', newPrice: 190_000, changedAt: '2026-01-25T10:00:00Z' }),
    ]
    const sale = computeZonePriceIndex(listings, [...rows, ...extra], NOW).zones[0]?.sale
    expect(sale?.points[0]).toMatchObject({ sample: 3, recordingsInMonth: 5, medianValue: 1900 })
    expect(sale?.properties).toBe(3)
    expect(sale?.recordings).toBe(5)
  })

  it('keeps rent separate as median €/month, without needing area', () => {
    const listings = [
      listing({ id: 'r1', transaction: 'rent', areaSqm: 0 }),
      listing({ id: 'r2', transaction: 'inchiriere', areaSqm: 50 }),
      listing({ id: 'r3', transaction: 'RENT', areaSqm: 60 }),
      listing({ id: 's1' }),
    ]
    const rows = [
      change({ propertyId: 'r1', newPrice: 500 }),
      change({ propertyId: 'r2', newPrice: 700 }),
      change({ propertyId: 'r3', newPrice: 900 }),
      change({ propertyId: 's1', newPrice: 200_000 }),
    ]
    const zone = computeZonePriceIndex(listings, rows, NOW).zones[0]
    expect(zone?.rent?.points[0]).toMatchObject({ sample: 3, medianValue: 700, index: 100 })
    expect(zone?.sale?.points[0]).toMatchObject({ sample: 1, sufficient: false })
  })

  it('excludes demo, unpublished and unknown listings, counted separately', () => {
    const listings = [
      listing({ id: 'demo', isDemo: true }),
      listing({ id: 'draft', status: 'DRAFT' }),
      listing({ id: 'ok' }),
    ]
    const rows = [
      change({ propertyId: 'demo' }),
      change({ propertyId: 'draft' }),
      change({ propertyId: 'ghost' }),
      change({ propertyId: 'ok' }),
    ]
    const result = computeZonePriceIndex(listings, rows, NOW)
    expect(result.excludedListing).toBe(3)
    expect(result.recordingsUsed).toBe(1)
    expect(result.zones[0]?.sale?.properties).toBe(1)
  })

  it('excludes non-EUR, non-positive, zero-area sale and future-dated recordings', () => {
    const listings = [listing({ id: 'a' }), listing({ id: 'b', areaSqm: 0 })]
    const rows = [
      change({ propertyId: 'a', currency: 'RON', newPrice: 900_000 }),
      change({ propertyId: 'a', newPrice: 0 }),
      change({ propertyId: 'b', newPrice: 100_000 }),
      change({ propertyId: 'a', changedAt: '2027-01-15T10:00:00Z' }),
      change({ propertyId: 'a', newPrice: 150_000 }),
    ]
    const result = computeZonePriceIndex(listings, rows, NOW)
    expect(result.excludedUnusable).toBe(4)
    expect(result.recordingsUsed).toBe(1)
  })

  it('groups zone spellings by normalized name and lists zones without recordings', () => {
    const listings = [
      listing({ id: 'a', zone: 'Floreasca' }),
      listing({ id: 'b', zone: 'floreasca ' }),
      listing({ id: 'c', zone: 'Militari' }),
    ]
    const rows = [change({ propertyId: 'a' }), change({ propertyId: 'b' })]
    const result = computeZonePriceIndex(listings, rows, NOW)
    expect(result.zones).toHaveLength(1)
    expect(result.zones[0]?.zone).toBe('Floreasca')
    expect(result.zones[0]?.sale?.points[0]?.sample).toBe(2)
    expect(result.zonesWithoutRecordings).toEqual(['Militari'])
  })

  it('enumerates months across a year boundary', () => {
    const { listings, rows } = threeSales()
    const december = rows.map((row) => ({ ...row, changedAt: '2025-12-15T10:00:00Z' }))
    const february = change({ propertyId: 'a', newPrice: 110_000, changedAt: '2026-02-01T10:00:00Z' })
    const sale = computeZonePriceIndex(listings, [...december, february], NOW).zones[0]?.sale
    expect(sale?.points.map((p) => p.month)).toEqual(['2025-12', '2026-01', '2026-02'])
    expect(sale?.points[1]?.recordingsInMonth).toBe(0)
  })

  it('returns an empty result with no recordings', () => {
    const result = computeZonePriceIndex([listing({})], [], NOW)
    expect(result.zones).toEqual([])
    expect(result.firstRecordedMonth).toBeNull()
    expect(result.zonesWithoutRecordings).toEqual(['Floreasca'])
  })
})

describe('priceIndexHistoryRowFromRow', () => {
  it('maps a raw history row, numeric strings included', () => {
    expect(
      priceIndexHistoryRowFromRow({
        property_id: 'a',
        old_price: '210000',
        new_price: '200000',
        currency: 'EUR',
        old_currency: null,
        changed_at: '2026-01-15T10:00:00Z',
        source: 'admin',
      }),
    ).toEqual({
      propertyId: 'a',
      newPrice: 200_000,
      currency: 'EUR',
      changedAt: '2026-01-15T10:00:00Z',
      source: 'admin',
      // Phase 47: previous price carried for report change direction.
      oldPrice: 210_000,
      oldCurrency: null,
    })
  })

  it('rejects rows without a property id or a valid price/date', () => {
    expect(priceIndexHistoryRowFromRow(null)).toBeNull()
    expect(priceIndexHistoryRowFromRow({ new_price: 1, changed_at: '2026-01-01' })).toBeNull()
    expect(
      priceIndexHistoryRowFromRow({ property_id: 'a', new_price: 'x', changed_at: '2026-01-01' }),
    ).toBeNull()
    expect(
      priceIndexHistoryRowFromRow({ property_id: 'a', new_price: 1, changed_at: 'nope' }),
    ).toBeNull()
  })
})
