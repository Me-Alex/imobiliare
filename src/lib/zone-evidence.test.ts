import { describe, expect, it } from 'vitest'
import {
  aggregateZoneEvidence,
  computePlatformMedianPricePerSqm,
  computeZoneEvidence,
  listingsInZone,
  median,
  normalizeZoneName,
  parsePopularFor,
  quantile,
  transactionKind,
} from './zone-evidence'
import type { Property, Zone } from './types'

const NOW = new Date('2026-12-28T12:00:00Z')

function property(overrides: Partial<Property>): Property {
  return {
    id: Math.random().toString(36).slice(2),
    title: 'Anunț',
    slug: 'anunt',
    description: '',
    type: 'APARTMENT',
    transaction: 'SALE',
    price: 100000,
    currency: 'EUR',
    areaSqm: 50,
    rooms: 2,
    bathrooms: 1,
    floor: 1,
    yearBuilt: 2000,
    address: '',
    zone: 'Militari',
    sector: 'Sector 6',
    city: 'București',
    lat: null,
    lng: null,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: null,
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    ...overrides,
  }
}

describe('median and quantile', () => {
  it('computes odd and even medians', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([])).toBeNull()
  })

  it('computes interpolated quartiles', () => {
    expect(quantile([1000, 2000, 3000, 4000], 0.25)).toBe(1750)
    expect(quantile([1000, 2000, 3000, 4000], 0.75)).toBe(3250)
    expect(quantile([], 0.5)).toBeNull()
  })
})

describe('zone name matching', () => {
  it('matches regardless of diacritics and case', () => {
    expect(normalizeZoneName('Dorobanți')).toBe('dorobanti')
    const listings = [property({ zone: 'Dorobanti' }), property({ zone: 'Militari' })]
    expect(listingsInZone(listings, 'Dorobanți')).toHaveLength(1)
  })

  it('normalizes transaction values from DB enums and mock data', () => {
    expect(transactionKind('SALE')).toBe('sale')
    expect(transactionKind('Vanzare')).toBe('sale')
    expect(transactionKind('Vânzare')).toBe('sale')
    expect(transactionKind('RENT')).toBe('rent')
    expect(transactionKind('Inchiriere')).toBe('rent')
    expect(transactionKind('Altceva')).toBe('other')
  })
})

describe('computeZoneEvidence', () => {
  it('computes sale €/m² median from non-demo listings only', () => {
    const listings = [
      property({ price: 100000, areaSqm: 50 }), // 2000/m²
      property({ price: 150000, areaSqm: 50 }), // 3000/m²
      property({ price: 200000, areaSqm: 50 }), // 4000/m²
      property({ price: 999999, areaSqm: 10, isDemo: true }), // demo: excluded
      property({ price: 600, areaSqm: 50, transaction: 'RENT' }), // rent: not in sale sample
      property({ zone: 'Unirii', price: 500000, areaSqm: 50 }), // other zone
    ]
    const evidence = computeZoneEvidence(listings, 'Militari', NOW)
    expect(evidence.totalListings).toBe(5)
    expect(evidence.demoListings).toBe(1)
    expect(evidence.realListings).toBe(4)
    expect(evidence.saleSample).toBe(3)
    expect(evidence.medianPricePerSqm).toBe(3000)
    expect(evidence.pricePerSqmMin).toBe(2000)
    expect(evidence.pricePerSqmMax).toBe(4000)
    // Quartiles need n >= 4
    expect(evidence.pricePerSqmQ1).toBeNull()
    expect(evidence.medianSalePrice).toBe(150000)
    expect(evidence.medianAreaSqm).toBe(50)
    expect(evidence.rentCount).toBe(1)
    expect(evidence.medianRent).toBeNull()
  })

  it('hides the median below the minimum sample instead of faking precision', () => {
    const listings = [
      property({ price: 100000, areaSqm: 50 }),
      property({ price: 150000, areaSqm: 50 }),
    ]
    const evidence = computeZoneEvidence(listings, 'Militari', NOW)
    expect(evidence.saleSample).toBe(2)
    expect(evidence.medianPricePerSqm).toBeNull()
    expect(evidence.medianSalePrice).toBeNull()
  })

  it('reports no credible sample when every listing is demo', () => {
    const listings = [
      property({ isDemo: true }),
      property({ isDemo: true }),
      property({ isDemo: true }),
      property({ isDemo: true }),
    ]
    const evidence = computeZoneEvidence(listings, 'Militari', NOW)
    expect(evidence.demoListings).toBe(4)
    expect(evidence.realListings).toBe(0)
    expect(evidence.saleSample).toBe(0)
    expect(evidence.medianPricePerSqm).toBeNull()
    expect(evidence.byType).toEqual([])
  })

  it('excludes missing area, non-positive price and non-EUR from the sample', () => {
    const listings = [
      property({ price: 100000, areaSqm: 50 }),
      property({ price: 150000, areaSqm: 50 }),
      property({ price: 200000, areaSqm: 50 }),
      property({ price: 100000, areaSqm: 0 }),
      property({ price: 0, areaSqm: 50 }),
      property({ price: 100000, areaSqm: 50, currency: 'RON' }),
    ]
    const evidence = computeZoneEvidence(listings, 'Militari', NOW)
    expect(evidence.saleCount).toBe(6)
    expect(evidence.saleSample).toBe(3)
    expect(evidence.medianPricePerSqm).toBe(3000)
  })

  it('computes quartiles, rent median, mix and freshness', () => {
    const listings = [
      property({ price: 50000, areaSqm: 50, rooms: 1, type: 'APARTMENT' }),
      property({ price: 100000, areaSqm: 50, rooms: 2, type: 'Apartament' }),
      property({ price: 150000, areaSqm: 50, rooms: 3, type: 'HOUSE' }),
      property({ price: 200000, areaSqm: 50, rooms: 5, type: 'Casa', createdAt: '2026-10-01T10:00:00Z' }),
      property({ price: 400, transaction: 'Inchiriere', rooms: 1 }),
      property({ price: 600, transaction: 'RENT', rooms: 2 }),
      property({ price: 800, transaction: 'RENT', rooms: 2 }),
    ]
    const evidence = computeZoneEvidence(listings, 'Militari', NOW)
    expect(evidence.pricePerSqmQ1).toBe(1750)
    expect(evidence.pricePerSqmQ3).toBe(3250)
    expect(evidence.medianRent).toBe(600)
    expect(evidence.byType).toEqual([
      { label: 'Apartament', count: 5 },
      { label: 'Casă', count: 2 },
    ])
    expect(evidence.byRooms).toContainEqual({ label: '4+ camere', count: 1 })
    expect(evidence.byRooms).toContainEqual({ label: '1 cameră', count: 2 })
    // 6 of 7 created 2026-12-20 (within 30 days of NOW), 1 in October
    expect(evidence.addedLast30Days).toBe(6)
    expect(evidence.newestListingAt).toBe('2026-12-20T10:00:00.000Z')
  })
})

describe('platform baseline and aggregation', () => {
  it('computes the platform median over non-demo sale listings', () => {
    const listings = [
      property({ price: 100000, areaSqm: 50 }),
      property({ price: 150000, areaSqm: 50 }),
      property({ price: 200000, areaSqm: 50 }),
      property({ price: 999999, areaSqm: 10, isDemo: true }),
    ]
    expect(computePlatformMedianPricePerSqm(listings)).toEqual({ median: 3000, sample: 3 })
    expect(computePlatformMedianPricePerSqm(listings.slice(0, 2))).toEqual({
      median: null,
      sample: 2,
    })
  })

  it('aggregates evidence per zone', () => {
    const zones: Zone[] = [
      {
        id: '1', name: 'Militari', slug: 'militari', sector: 'Sector 6',
        description: null, avgPriceSqm: 1800, demand: 'Moderată',
        popularFor: '["Apartamente"]', sortOrder: 1,
      },
      {
        id: '2', name: 'Unirii', slug: 'unirii', sector: 'Sector 3',
        description: null, avgPriceSqm: 2500, demand: 'Moderată',
        popularFor: 'nu-i json', sortOrder: 2,
      },
    ]
    const rows = aggregateZoneEvidence(zones, [property({})], NOW)
    expect(rows[0]?.evidence.totalListings).toBe(1)
    expect(rows[1]?.evidence.totalListings).toBe(0)
  })

  it('parses popularFor defensively', () => {
    expect(parsePopularFor('["Apartamente", 3, ""]')).toEqual(['Apartamente'])
    expect(parsePopularFor('nu-i json')).toEqual([])
    expect(parsePopularFor(null)).toEqual([])
    expect(parsePopularFor(undefined)).toEqual([])
  })
})
