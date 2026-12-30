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

describe('Phase 41 dispersion and empirical bands', () => {
  const now = new Date('2026-12-30T00:00:00.000Z')
  const fromPerSqm = (values: number[]) =>
    values.map((perSqm) => listing({ price: perSqm * 65 }))

  it('computes IQR dispersion and central+outer bands at n=12', () => {
    const result = estimateValuation(
      fromPerSqm([1000, 1200, 1400, 1600, 1800, 2000, 2000, 2200, 2400, 2600, 2800, 3000]),
      input,
      now,
    )
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    expect(result.dispersion.sample).toBe(12)
    expect(result.dispersion.q1PricePerSqm).toBe(1550)
    expect(result.dispersion.q3PricePerSqm).toBe(2450)
    expect(result.dispersion.iqrPricePerSqm).toBe(900)
    expect(result.dispersion.relativeIqrPercent).toBe(45)
    // Wide dispersion stays low-grade even at n=12.
    expect(result.dispersion.grade).toBe('scazuta')
    expect(result.dispersion.gradeBasis).toContain('n=12')
    expect(result.dispersion.gradeBasis).toContain('45,0%')
    expect(result.confidenceBands.map((b) => b.key)).toEqual(['central', 'outer'])
    const outer = result.confidenceBands[1]
    expect(outer?.basis).toBe('percentile-10-90')
    expect(outer?.lowPricePerSqm).toBe(1220)
    expect(outer?.highPricePerSqm).toBe(2780)
    expect(outer?.lowValue).toBe(1220 * 65)
    expect(result.outerBandUnavailableReason).toBeNull()
  })

  it('grades a tight n=12 sample high and a tight n=8 sample medium', () => {
    const high = estimateValuation(
      fromPerSqm([1900, 1950, 1950, 2000, 2000, 2000, 2000, 2000, 2000, 2050, 2050, 2100]),
      input,
      now,
    )
    expect(high.status).toBe('estimated')
    if (high.status === 'estimated') expect(high.dispersion.grade).toBe('ridicata')

    const medium = estimateValuation(
      fromPerSqm([1600, 1800, 1900, 2000, 2000, 2100, 2200, 2400]),
      input,
      now,
    )
    expect(medium.status).toBe('estimated')
    if (medium.status !== 'estimated') return
    expect(medium.dispersion.grade).toBe('moderata')
    expect(medium.dispersion.relativeIqrPercent).toBe(12.5)
    // Outer band withheld below n=10, with the count stated.
    expect(medium.confidenceBands).toHaveLength(1)
    expect(medium.outerBandUnavailableReason).toContain('n=8')
  })

  it('shows outer band exactly at n=10 and not at n=9', () => {
    const ten = estimateValuation(fromPerSqm(Array(10).fill(2000)), input, now)
    const nine = estimateValuation(fromPerSqm(Array(9).fill(2000)), input, now)
    expect(ten.status).toBe('estimated')
    expect(nine.status).toBe('estimated')
    if (ten.status === 'estimated') expect(ten.confidenceBands).toHaveLength(2)
    if (nine.status === 'estimated') {
      expect(nine.confidenceBands).toHaveLength(1)
      expect(nine.outerBandUnavailableReason).toContain('n=9')
    }
  })

  it('keeps n=3 honest: no quartiles, min-max band, low grade, demo excluded', () => {
    const result = estimateValuation(
      [
        ...fromPerSqm([1000, 2000, 3000]),
        listing({ price: 999_999, isDemo: true }),
      ],
      input,
      now,
    )
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    expect(result.dispersion.q1PricePerSqm).toBeNull()
    expect(result.dispersion.iqrPricePerSqm).toBeNull()
    expect(result.dispersion.relativeIqrPercent).toBeNull()
    expect(result.dispersion.grade).toBe('scazuta')
    expect(result.dispersion.maxPricePerSqm).toBe(3000)
    expect(result.confidenceBands).toHaveLength(1)
    expect(result.confidenceBands[0]?.basis).toBe('min-max')
    expect(result.outerBandUnavailableReason).toContain('n=3')
  })
})

describe('Phase 41 sensitivity table', () => {
  const now = new Date('2026-12-30T00:00:00.000Z')

  it('builds headline + subgroup rows with n= and deltas, deduping identical membership', () => {
    const properties = [
      ...Array.from({ length: 4 }, () =>
        listing({ rooms: 3, areaSqm: 65, price: 130_000, createdAt: '2026-12-01T00:00:00.000Z' }),
      ),
      ...Array.from({ length: 4 }, () =>
        listing({ rooms: 2, areaSqm: 50, price: 150_000, createdAt: '2026-06-01T00:00:00.000Z' }),
      ),
      ...Array.from({ length: 4 }, () =>
        listing({ rooms: 4, areaSqm: 100, price: 180_000, createdAt: '2026-12-20T00:00:00.000Z' }),
      ),
    ]
    const result = estimateValuation(properties, input, now)
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    expect(result.estimatedValue).toBe(130_000)
    const byKey = new Map(result.sensitivityTable.map((row) => [row.key, row]))
    expect(byKey.get('headline')).toMatchObject({
      sample: 12, impliedValue: 130_000, deltaValue: 0, deltaPercent: 0, isHeadline: true,
    })
    expect(byKey.get('rooms-same')).toMatchObject({ sample: 4, impliedValue: 130_000 })
    expect(byKey.get('rooms-minus-one')).toMatchObject({
      sample: 4, medianPricePerSqm: 3000, impliedValue: 195_000,
      deltaValue: 65_000, deltaPercent: 50,
    })
    expect(byKey.get('rooms-plus-one')).toMatchObject({
      sample: 4, impliedValue: 117_000, deltaValue: -13_000, deltaPercent: -10,
    })
    expect(byKey.get('area-similar')).toMatchObject({
      sample: 8, medianPricePerSqm: 2500, impliedValue: 162_500, deltaPercent: 25,
    })
    // area-larger is the same 4 listings as rooms-plus-one: deduped.
    expect(byKey.has('area-larger')).toBe(false)
    expect(byKey.has('area-smaller')).toBe(false)
    expect(byKey.get('recent-listings')).toMatchObject({
      sample: 8, medianPricePerSqm: 1900, impliedValue: 123_500, deltaPercent: -5,
    })
    // Legacy lines derive from the same rows.
    expect(result.sensitivity.map((line) => line.sample)).toEqual([4, 8])
  })

  it('omits subgroups below the minimum sample instead of padding', () => {
    const properties = [
      ...Array.from({ length: 6 }, () => listing({ rooms: 3, price: 130_000 })),
      ...Array.from({ length: 2 }, () => listing({ rooms: 4, price: 260_000 })),
    ]
    const result = estimateValuation(properties, input, now)
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    expect(result.sensitivityTable.some((row) => row.key === 'rooms-plus-one')).toBe(false)
  })

  it('excludes future-dated listings from the recent subgroup', () => {
    const properties = [
      ...Array.from({ length: 4 }, () =>
        listing({ createdAt: '2026-12-01T00:00:00.000Z' }),
      ),
      ...Array.from({ length: 3 }, () =>
        listing({ createdAt: '2026-01-01T00:00:00.000Z' }),
      ),
      listing({ createdAt: '2027-06-01T00:00:00.000Z' }),
    ]
    const result = estimateValuation(properties, input, now)
    expect(result.status).toBe('estimated')
    if (result.status !== 'estimated') return
    const recent = result.sensitivityTable.find((row) => row.key === 'recent-listings')
    expect(recent?.sample).toBe(4)
  })
})
