import { describe, expect, it } from 'vitest'
import type { PriceIndexHistoryRow } from './price-index'
import { computeRentIndex, type RentIndexListingRow } from './rent-index'

const NOW = new Date('2026-12-30T00:00:00Z')

const rent = (patch: Partial<RentIndexListingRow>): RentIndexListingRow => ({
  id: 'r1',
  zone: 'Floreasca',
  transaction: 'rent',
  price: 800,
  currency: 'EUR',
  areaSqm: 60,
  status: 'PUBLISHED',
  ...patch,
})

const change = (patch: Partial<PriceIndexHistoryRow>): PriceIndexHistoryRow => ({
  propertyId: 'r1',
  newPrice: 800,
  currency: 'EUR',
  changedAt: '2026-01-15T10:00:00Z',
  source: 'update',
  ...patch,
})

/** Three Floreasca rents recording in January, one moving in March. */
function threeRents() {
  const listings = [
    rent({ id: 'a', price: 600 }),
    rent({ id: 'b', price: 900 }),
    rent({ id: 'c', price: 1200 }),
  ]
  const rows = [
    change({ propertyId: 'a', newPrice: 500 }),
    change({ propertyId: 'b', newPrice: 700 }),
    change({ propertyId: 'c', newPrice: 900 }),
    change({ propertyId: 'b', newPrice: 800, changedAt: '2026-03-10T10:00:00Z' }),
  ]
  return { listings, rows }
}

describe('computeRentIndex recorded series', () => {
  it('pools zones into a platform series with median, n= and base 100', () => {
    const { listings, rows } = threeRents()
    const result = computeRentIndex(listings, rows, NOW)
    expect(result.platformSeries?.points.map((p) => p.month)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
    ])
    expect(result.platformSeries?.points[0]).toMatchObject({
      sample: 3,
      recordingsInMonth: 3,
      medianValue: 700,
      index: 100,
      sufficient: true,
    })
    // March median is the recorded 800, not the current asking 900.
    expect(result.platformSeries?.points[2]?.medianValue).toBe(800)
    expect(result.platformSeries?.recordings).toBe(4)
    expect(result.platformSeries?.properties).toBe(3)
  })

  it('states gaps: February carries recorded rents with 0 recordings', () => {
    const { listings, rows } = threeRents()
    const result = computeRentIndex(listings, rows, NOW)
    expect(result.platformSeries?.points[1]).toMatchObject({
      recordingsInMonth: 0,
      sample: 3,
      medianValue: 700,
    })
    expect(result.gaps).toEqual({
      totalMonths: 3,
      monthsWithRecordings: 2,
      monthsWithoutRecordings: 1,
      longestGapMonths: 1,
      insufficientMonths: 0,
    })
  })

  it('excludes initial baselines and counts them for rent listings', () => {
    const { listings, rows } = threeRents()
    const result = computeRentIndex(
      listings,
      [
        ...rows,
        change({ propertyId: 'a', source: 'initial', newPrice: 300, changedAt: '2020-05-01T00:00:00Z' }),
      ],
      NOW,
    )
    expect(result.excludedInitial).toBe(1)
    expect(result.platformSeries?.firstRecordedMonth).toBe('2026-01')
  })

  it('hides the median below n<3 and reports insufficient months', () => {
    const listings = [rent({ id: 'a' }), rent({ id: 'b' })]
    const rows = [change({ propertyId: 'a' }), change({ propertyId: 'b', newPrice: 1000 })]
    const result = computeRentIndex(listings, rows, NOW)
    expect(result.platformSeries?.points[0]).toMatchObject({
      sample: 2,
      medianValue: null,
      index: null,
      sufficient: false,
    })
    expect(result.gaps?.insufficientMonths).toBe(1)
    expect(result.zones[0]?.recordedInsufficientOnly).toBe(true)
    expect(result.zones[0]?.latestSufficient).toBeNull()
  })

  it('excludes non-EUR, future and sale recordings from the rent series', () => {
    const { listings, rows } = threeRents()
    const withSale = [...listings, rent({ id: 's1', transaction: 'sale', price: 150_000 })]
    const result = computeRentIndex(
      withSale,
      [
        ...rows,
        change({ propertyId: 'a', currency: 'RON', newPrice: 3000, changedAt: '2026-02-01T10:00:00Z' }),
        change({ propertyId: 'a', newPrice: 9999, changedAt: '2027-01-01T10:00:00Z' }),
        change({ propertyId: 's1', newPrice: 140_000 }),
      ],
      NOW,
    )
    expect(result.excludedUnusableRecordings).toBe(2)
    expect(result.platformSeries?.recordings).toBe(4)
    expect(result.platformSeries?.points[1]?.medianValue).toBe(700)
  })

  it('summarises per-zone recorded latest sufficient point and zones without recordings', () => {
    const { listings, rows } = threeRents()
    const result = computeRentIndex(
      [...listings, rent({ id: 'd', zone: 'Titan', price: 550 })],
      rows,
      NOW,
    )
    const floreasca = result.zones.find((z) => z.zone === 'Floreasca')
    expect(floreasca?.latestSufficient).toMatchObject({
      month: '2026-03',
      medianRent: 800,
      sample: 3,
    })
    expect(floreasca?.recordings).toBe(4)
    expect(result.zonesWithoutRecordings).toEqual(['Titan'])
  })
})

describe('computeRentIndex asking snapshot', () => {
  it('keeps asking median separate from recorded median', () => {
    const { listings, rows } = threeRents()
    const result = computeRentIndex(listings, rows, NOW)
    // Asking now: 600/900/1200 -> 900. Recorded March median: 800.
    expect(result.asking).toEqual({ sample: 3, medianRent: 900, sufficient: true })
    expect(result.platformSeries?.points[2]?.medianValue).toBe(800)
  })

  it('excludes demo, unpublished and non-EUR asking rents, counted', () => {
    const listings = [
      rent({ id: 'a', price: 600 }),
      rent({ id: 'b', price: 900 }),
      rent({ id: 'c', price: 1200 }),
      rent({ id: 'demo', price: 100, isDemo: true }),
      rent({ id: 'draft', price: 100, status: 'DRAFT' }),
      rent({ id: 'ron', price: 4000, currency: 'RON' }),
      rent({ id: 'zero', price: 0 }),
    ]
    const result = computeRentIndex(listings, [], NOW)
    expect(result.asking).toEqual({ sample: 3, medianRent: 900, sufficient: true })
    expect(result.excludedDemoRent).toBe(1)
    expect(result.excludedUnpublishedRent).toBe(1)
    expect(result.askingExcludedByCurrency).toEqual([{ currency: 'RON', count: 1 }])
    expect(result.askingExcludedInvalidPrice).toBe(1)
    expect(result.platformSeries).toBeNull()
    expect(result.gaps).toBeNull()
  })

  it('hides asking median below n<3, per zone too', () => {
    const result = computeRentIndex([rent({ id: 'a' }), rent({ id: 'b', zone: 'Titan' })], [], NOW)
    expect(result.asking).toEqual({ sample: 2, medianRent: null, sufficient: false })
    expect(result.zones.every((z) => z.asking.medianRent === null)).toBe(true)
  })

  it('counts zone-less rents in asking but out of the recorded series', () => {
    const listings = [
      rent({ id: 'a', price: 600 }),
      rent({ id: 'b', price: 900 }),
      rent({ id: 'c', price: 1200, zone: '' }),
    ]
    const rows = [
      change({ propertyId: 'a', newPrice: 500 }),
      change({ propertyId: 'b', newPrice: 700 }),
      change({ propertyId: 'c', newPrice: 900 }),
    ]
    const result = computeRentIndex(listings, rows, NOW)
    expect(result.asking.sample).toBe(3)
    expect(result.askingWithoutZone).toBe(1)
    expect(result.rentListingsWithoutZone).toBe(1)
    expect(result.platformSeries?.properties).toBe(2)
  })

  it('reports deposit and advance separately, never folded into rent', () => {
    const listings = [
      rent({ id: 'a', price: 600, rentalDepositAmount: 600, rentalDepositCurrency: 'EUR', rentalAdvanceMonths: 1 }),
      rent({ id: 'b', price: 900, rentalDepositAmount: 1800, rentalDepositCurrency: 'EUR', rentalAdvanceMonths: 2 }),
      rent({ id: 'c', price: 1200, rentalDepositAmount: 5000, rentalDepositCurrency: 'RON', rentalAdvanceMonths: 0 }),
      rent({ id: 'd', price: 1500, rentalDepositAmount: 1500, rentalDepositCurrency: 'EUR' }),
    ]
    const result = computeRentIndex(listings, [], NOW)
    expect(result.asking.medianRent).toBe(1050)
    expect(result.deposit).toEqual({ sample: 3, medianRent: 1500, sufficient: true })
    expect(result.depositExcludedNonEur).toBe(1)
    expect(result.advance).toEqual({ sample: 3, medianMonths: 1, sufficient: true })
  })

  it('empty input yields explicit empty states, no invented figures', () => {
    const result = computeRentIndex([], [], NOW)
    expect(result.platformSeries).toBeNull()
    expect(result.asking).toEqual({ sample: 0, medianRent: null, sufficient: false })
    expect(result.zones).toEqual([])
    expect(result.deposit.sample).toBe(0)
    expect(result.advance.medianMonths).toBeNull()
  })
})
