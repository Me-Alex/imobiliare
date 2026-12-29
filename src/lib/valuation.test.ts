import { describe, expect, it } from 'vitest'
import type { Property } from '@/lib/types'
import { estimateValuation, normalizeValuationType } from './valuation'

let seq = 0
function listing(overrides: Partial<Property> = {}): Property {
  seq += 1
  return {
    id: `p${seq}`,
    title: `Anunț ${seq}`,
    slug: `anunt-${seq}`,
    description: '',
    type: 'Apartament',
    transaction: 'Vanzare',
    price: 130_000,
    currency: 'EUR',
    areaSqm: 65,
    rooms: 3,
    bathrooms: 1,
    floor: 4,
    yearBuilt: 2005,
    address: '',
    zone: 'Titan',
    sector: 'Sector 3',
    city: 'București',
    lat: null,
    lng: null,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

const input = {
  type: 'Apartament',
  transaction: 'Vanzare',
  zone: 'Titan',
  sector: 'Sector 3',
  areaSqm: 65,
  rooms: 3,
}

describe('estimateValuation', () => {
  it('estimates from the median €/m² of real zone+type comparables', () => {
    const properties = [1000, 2000, 3000, 4000].map((perSqm) =>
      listing({ price: perSqm * 65 }),
    )
    const result = estimateValuation(properties, input)
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    expect(result.tier).toBe('zone-type')
    expect(result.sample).toBe(4)
    expect(result.medianPricePerSqm).toBe(2500)
    expect(result.estimatedValue).toBe(162_500)
    expect(result.rangeBasis).toBe('interquartile')
    // Q1=1750, Q3=3250 (linear interpolation)
    expect(result.rangeLow).toBe(Math.round(1750 * 65))
    expect(result.rangeHigh).toBe(Math.round(3250 * 65))
    expect(result.comparables).toHaveLength(4)
    expect(result.comparables[0]?.slug).toBeTruthy()
  })

  it('excludes demo and non-EUR listings and counts them', () => {
    const properties = [
      listing({ price: 65_000 }),
      listing({ price: 130_000 }),
      listing({ price: 195_000 }),
      listing({ price: 999_999, isDemo: true }),
      listing({ price: 500_000, currency: 'RON' }),
      listing({ price: 0 }),
    ]
    const result = estimateValuation(properties, input)
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    expect(result.sample).toBe(3)
    expect(result.demoExcluded).toBe(1)
    expect(result.unusableExcluded).toBe(2)
    expect(result.rangeBasis).toBe('min-max')
    expect(result.rangeLow).toBe(65_000)
    expect(result.rangeHigh).toBe(195_000)
  })

  it('never mixes rent into a sale estimate (and vice versa)', () => {
    const properties = [
      listing({ price: 130_000 }),
      listing({ price: 130_000 }),
      listing({ price: 130_000 }),
      listing({ transaction: 'Inchiriere', price: 650 }),
      listing({ transaction: 'Inchiriere', price: 650 }),
      listing({ transaction: 'Inchiriere', price: 650 }),
    ]
    const sale = estimateValuation(properties, input)
    expect(sale.status).toBe('estimated')
    if (sale.status === 'estimated') expect(sale.estimatedValue).toBe(130_000)

    const rent = estimateValuation(properties, { ...input, transaction: 'Inchiriere' })
    expect(rent.status).toBe('estimated')
    if (rent.status === 'estimated') {
      expect(rent.transactionKind).toBe('rent')
      expect(rent.estimatedValue).toBe(650)
    }
  })

  it('widens tiers only when the narrow tier is too small', () => {
    const properties = [
      listing({ zone: 'Titan', price: 130_000 }),
      listing({ zone: 'Titan', type: 'Casa', price: 260_000 }),
      listing({ zone: 'Titan', type: 'Casa', price: 260_000 }),
      listing({ zone: 'Titan', type: 'Casa', price: 260_000 }),
    ]
    const result = estimateValuation(properties, input)
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    expect(result.tier).toBe('zone')
    expect(result.sample).toBe(4)
  })

  it('prefers a narrow tier with a preferred sample over widening', () => {
    const narrow = Array.from({ length: 8 }, () => listing({ price: 130_000 }))
    const wide = Array.from({ length: 20 }, () =>
      listing({ zone: 'Militari', price: 65_000 }),
    )
    const result = estimateValuation([...narrow, ...wide], input)
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    expect(result.tier).toBe('zone-type')
    expect(result.sample).toBe(8)
  })

  it('returns explicit insufficient data instead of inventing a figure', () => {
    const result = estimateValuation([listing(), listing({ isDemo: true })], input)
    expect(result.status).toBe('insufficient_data')
    if (result.status !== 'insufficient_data') return
    expect(result.sample).toBe(1)
    expect(result.demoExcluded).toBe(1)
    expect(result.tierCounts.length).toBeGreaterThan(0)
    expect('estimatedValue' in result).toBe(false)
  })

  it('lists floor/year/condition as unquantified, never priced', () => {
    const properties = [listing(), listing(), listing()]
    const result = estimateValuation(properties, {
      ...input,
      floor: 0,
      yearBuilt: 1975,
      condition: 'Necesita renovare',
    })
    expect(result.unquantifiedFactors).toHaveLength(3)
    expect(result.unquantifiedFactors.join(' ')).toContain('necuantificat')
  })

  it('derives sensitivity lines from subgroups of the same sample', () => {
    const threeRooms = Array.from({ length: 4 }, () =>
      listing({ rooms: 3, price: 130_000 }),
    )
    const twoRooms = Array.from({ length: 4 }, () =>
      listing({ rooms: 2, areaSqm: 50, price: 150_000 }),
    )
    const result = estimateValuation([...threeRooms, ...twoRooms], input)
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    const roomsLine = result.sensitivity.find((s) => s.label.includes('camere'))
    expect(roomsLine?.sample).toBe(4)
    expect(roomsLine?.medianPricePerSqm).toBe(2000)
    expect(roomsLine?.impliedValue).toBe(130_000)
  })

  it('matches form type aliases to listing types', () => {
    expect(normalizeValuationType('Garsoniera')).toBe('apartament')
    expect(normalizeValuationType('Spatiu Comercial')).toBe('comercial')
    expect(normalizeValuationType('Casă')).toBe('casa')
    const properties = [listing(), listing(), listing()]
    const result = estimateValuation(properties, { ...input, type: 'Garsoniera', rooms: 1 })
    expect(result.status).toBe('estimated')
    if (result.status === 'estimated') expect(result.tier).toBe('zone-type')
  })

  it('orders comparables by similarity and caps the list', () => {
    const properties = Array.from({ length: 12 }, (_, i) =>
      listing({ areaSqm: 40 + i * 10, price: (40 + i * 10) * 2000 }),
    )
    const result = estimateValuation(properties, input)
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    expect(result.comparables).toHaveLength(8)
    expect(result.comparables[0]?.areaSqm).toBe(60)
  })
})
