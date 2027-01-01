import { describe, expect, it } from 'vitest'
import type { Property } from '@/lib/types'
import {
  explainCatalogSort,
  explainRelatedScore,
  getRelatedListings,
  listingSortFactor,
  normalizeCatalogSort,
  sortCatalogProperties,
} from '@/lib/search-ranking'

function makeProperty(overrides: Partial<Property>): Property {
  return {
    id: 'p1',
    title: 'Apartament test',
    slug: 'apartament-test',
    description: 'Descriere',
    type: 'APARTMENT',
    transaction: 'SALE',
    price: 100000,
    currency: 'EUR',
    areaSqm: 60,
    rooms: 2,
    bathrooms: 1,
    floor: 2,
    yearBuilt: 2000,
    address: 'Str. Test nr. 1',
    zone: 'Floreasca',
    sector: 'Sector 2',
    city: 'București',
    lat: null,
    lng: null,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: null,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

describe('normalizeCatalogSort', () => {
  it('keeps known sorts and defaults everything else to newest', () => {
    expect(normalizeCatalogSort('priceAsc')).toBe('priceAsc')
    expect(normalizeCatalogSort('commuteAsc')).toBe('commuteAsc')
    expect(normalizeCatalogSort('')).toBe('newest')
    expect(normalizeCatalogSort(null)).toBe('newest')
    expect(normalizeCatalogSort('relevance')).toBe('relevance') // Phase 119: explicit opt-in sort
  })
})

describe('sortCatalogProperties', () => {
  const cheap = makeProperty({ id: 'a', price: 80000, areaSqm: 40, createdAt: '2026-11-01T10:00:00Z' })
  const mid = makeProperty({ id: 'b', price: 120000, areaSqm: 90, createdAt: '2026-12-20T10:00:00Z' })
  const pricey = makeProperty({ id: 'c', price: 200000, areaSqm: 70, createdAt: '2026-12-10T10:00:00Z' })
  const all = [mid, pricey, cheap]

  it('sorts by the chosen field only', () => {
    expect(sortCatalogProperties(all, 'priceAsc').map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(sortCatalogProperties(all, 'priceDesc').map((p) => p.id)).toEqual(['c', 'b', 'a'])
    expect(sortCatalogProperties(all, 'areaDesc').map((p) => p.id)).toEqual(['b', 'c', 'a'])
    expect(sortCatalogProperties(all, 'newest').map((p) => p.id)).toEqual(['b', 'c', 'a'])
    expect(sortCatalogProperties(all, '').map((p) => p.id)).toEqual(['b', 'c', 'a'])
  })

  it('featured never moves a listing in the catalog (no hidden boost)', () => {
    const boosted = makeProperty({ id: 'z', price: 999999, featured: true, createdAt: '2026-01-01T10:00:00Z' })
    expect(sortCatalogProperties([boosted, cheap], 'priceAsc').map((p) => p.id)).toEqual(['a', 'z'])
    expect(sortCatalogProperties([boosted, mid], 'newest').map((p) => p.id)).toEqual(['b', 'z'])
    expect(sortCatalogProperties([boosted, mid], 'areaDesc')[0]?.id).toBe('b')
  })

  it('breaks ties deterministically: newer first, then id', () => {
    const older = makeProperty({ id: 'm', price: 100000, createdAt: '2026-12-01T10:00:00Z' })
    const newer = makeProperty({ id: 'n', price: 100000, createdAt: '2026-12-05T10:00:00Z' })
    const sameDate = makeProperty({ id: 'a', price: 100000, createdAt: '2026-12-05T10:00:00Z' })
    expect(sortCatalogProperties([older, newer, sameDate], 'priceAsc').map((p) => p.id)).toEqual(['a', 'n', 'm'])
  })

  it('does not mutate the input array', () => {
    const input = [pricey, cheap]
    sortCatalogProperties(input, 'priceAsc')
    expect(input.map((p) => p.id)).toEqual(['c', 'a'])
  })
})

describe('explainCatalogSort', () => {
  it('states the rule, the tie-break, and the no-boost guarantee', () => {
    const explanation = explainCatalogSort('priceAsc')
    expect(explanation.title).toContain('Preț crescător')
    expect(explanation.rule).toContain('cel mai mic la cel mai mare')
    expect(explanation.factors.join(' ')).toContain('nu reordonează decât dacă alegi explicit')
    expect(explanation.noBoost).toContain('contra cost')
    expect(explanation.noBoost).toContain('nu influențează ordinea')
    expect(explanation.noBoost).not.toContain('popularitate măsurată')
  })

  it('adds query and featured-filter factors only when active', () => {
    const plain = explainCatalogSort('newest')
    expect(plain.factors.join(' ')).not.toContain('Textul căutat')
    const contextual = explainCatalogSort('newest', { hasQuery: true, featuredOnly: true })
    expect(contextual.factors.join(' ')).toContain('nu schimbă ordinea')
    expect(contextual.factors.join(' ')).toContain('Doar evidențiate')
  })

  it('explains commute unknowns going last', () => {
    expect(explainCatalogSort('commuteAsc').rule).toContain('apar la final')
  })

  it('explains the two-destination commute sorts (Phase 58)', () => {
    expect(normalizeCatalogSort('commute2Asc')).toBe('commute2Asc')
    expect(normalizeCatalogSort('commuteSumAsc')).toBe('commuteSumAsc')
    expect(normalizeCatalogSort('commuteMaxAsc')).toBe('commuteMaxAsc')
    expect(explainCatalogSort('commuteSumAsc').rule).toContain('suma timpilor de drum')
    expect(explainCatalogSort('commuteMaxAsc').rule).toContain('cel mai lung')
    expect(explainCatalogSort('commute2Asc').rule).toContain('a doua destinație')
  })
})

describe('listingSortFactor', () => {
  const property = makeProperty({ price: 120000, areaSqm: 75, featured: true, isDemo: true })

  it('shows the exact value that placed the listing', () => {
    expect(listingSortFactor(property, 'priceAsc')).toMatchObject({ criterion: 'Preț', value: '120.000 EUR' })
    expect(listingSortFactor(property, 'areaDesc')).toMatchObject({ criterion: 'Suprafață', value: '75 m²' })
    expect(listingSortFactor(property, 'newest').criterion).toBe('Publicat')
    expect(listingSortFactor(property, 'commuteAsc', { commuteMinutes: 24.4 }).value).toContain('24 min')
    expect(listingSortFactor(property, 'commuteAsc', { commuteMinutes: null }).value).toContain('necunoscut')
    expect(listingSortFactor(property, 'commuteSumAsc', { commuteMinutes: 41.2 }))
      .toMatchObject({ criterion: 'Timp de drum (suma)' })
    expect(listingSortFactor(property, 'commuteMaxAsc', { commuteMinutes: null }).criterion)
      .toBe('Timp de drum (cel mai lung)')
  })

  it('labels demo and states featured has no effect on order', () => {
    const factor = listingSortFactor(property, 'priceAsc')
    expect(factor.notes).toContain('Anunț Demo')
    expect(factor.notes.join(' ')).toContain('fără efect asupra ordinii')
  })
})

describe('related listings score', () => {
  const base = makeProperty({ id: 'base', price: 100000 })
  const twin = makeProperty({ id: 'twin', price: 110000 })
  const far = makeProperty({
    id: 'far',
    zone: 'Militari',
    transaction: 'RENT',
    type: 'HOUSE',
    price: 300000,
  })

  it('breaks the score down factor by factor, max 12', () => {
    const breakdown = explainRelatedScore(base, twin)
    expect(breakdown.score).toBe(12)
    expect(breakdown.maxScore).toBe(12)
    expect(breakdown.factors.map((f) => f.points)).toEqual([5, 3, 2, 2])
    expect(explainRelatedScore(base, far).score).toBe(0)
    const partial = explainRelatedScore(base, makeProperty({ id: 'x', price: 135000, type: 'HOUSE' }))
    expect(partial.factors.map((f) => f.points)).toEqual([5, 3, 0, 1])
  })

  it('featured no longer breaks ties (hidden boost removed)', () => {
    const featuredOlder = makeProperty({ id: 'f', price: 110000, featured: true, createdAt: '2026-11-01T10:00:00Z' })
    const plainNewer = makeProperty({ id: 'p', price: 110000, featured: false, createdAt: '2026-12-15T10:00:00Z' })
    const related = getRelatedListings(base, [featuredOlder, plainNewer])
    expect(related.map((entry) => entry.property.id)).toEqual(['p', 'f'])
    expect(related[0]?.breakdown.score).toBe(related[1]?.breakdown.score)
  })

  it('excludes itself and unpublished listings, respects the limit', () => {
    const draft = makeProperty({ id: 'draft', status: 'DRAFT' })
    const related = getRelatedListings(base, [base, draft, twin, far], 1)
    expect(related).toHaveLength(1)
    expect(related[0]?.property.id).toBe('twin')
  })
})
