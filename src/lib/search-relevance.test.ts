import { describe, expect, it } from 'vitest'
import {
  describeSearchExpansion,
  expandSearchQuery,
  matchListingSearch,
  sortBySearchRelevance,
  tokenizeSearchQuery,
} from './search-relevance'
import { explainCatalogSort, normalizeCatalogSort } from './search-ranking'
import { buildCatalogUrl, parseCatalogParams, DEFAULT_CATALOG_STATE } from './catalog-url'

const listing = (over: Record<string, unknown> = {}) => ({
  id: 'a',
  title: 'Apartament 2 camere Militari',
  description: 'Balcon închis, aproape de metrou.',
  address: 'Strada Lujerului',
  zone: 'Militari',
  type: 'APARTMENT',
  transaction: 'SALE',
  createdAt: '2027-01-01T00:00:00Z',
  ...over,
})

describe('Romanian search relevance (Phase 119)', () => {
  it('tokenizes diacritic-insensitively and requires every token (AND)', () => {
    expect(tokenizeSearchQuery('Garsonieră în Militari!')).toEqual(['garsoniera', 'in', 'militari'])
    expect(matchListingSearch(listing(), 'apartament militari').matched).toBe(true)
    expect(matchListingSearch(listing(), 'apartament drumul taberei').matched).toBe(false)
    expect(matchListingSearch(listing({ title: 'Apartament în Drumul Taberei', zone: 'Drumul Taberei' }), 'apartament drumul taberei').matched).toBe(true)
  })

  it('synonyms match type/transaction labels, disclosed to the user', () => {
    expect(matchListingSearch(listing(), 'garsoniera').matched).toBe(true)
    expect(matchListingSearch(listing({ transaction: 'RENT', title: 'Apartament 2 camere' }), 'chirie').matched).toBe(true)
    expect(matchListingSearch(listing(), 'chirie').matched).toBe(false)
    expect(matchListingSearch(listing({ type: 'VILLA', title: 'Proprietate Pipera' }), 'casa').matched).toBe(true)
    expect(matchListingSearch(listing({ type: 'LAND', title: 'Lot intravilan' }), 'parcela').matched).toBe(true)
    expect(describeSearchExpansion('garsoniera chirie').join(' ')).toContain('Apartament')
    expect(describeSearchExpansion('garsoniera chirie').join(' ')).toContain('închiriere')
    expect(expandSearchQuery('militari')[0]?.expansionLabel).toBeNull()
  })

  it('prefix matching covers Romanian inflections', () => {
    expect(matchListingSearch(listing(), 'apartamente').matched).toBe(true)
    expect(matchListingSearch(listing(), 'balcon').matched).toBe(true)
    expect(matchListingSearch(listing(), 'terasa').matched).toBe(true) // synonym group
    expect(matchListingSearch(listing({ description: 'Fără balcon.' }), 'piscina').matched).toBe(false)
  })

  it('score is the disclosed field sum; relevance order ties break newer, then id', () => {
    const titleHit = listing({ id: 't', title: 'Garsonieră Militari' })
    const descHit = listing({ id: 'd', title: 'Apartament Militari', description: 'Fostă garsonieră mare.' })
    expect(matchListingSearch(titleHit, 'garsoniera').score).toBe(3)
    // Synonym-only title match (apartament) scores 3-1=2: exact word wins.
    expect(matchListingSearch(descHit, 'garsoniera').score).toBe(2)
    const sorted = sortBySearchRelevance(
      [listing({ id: 'b', createdAt: '2027-01-02T00:00:00Z' }), titleHit, listing({ id: 'a', createdAt: '2027-01-02T00:00:00Z' })],
      'garsoniera',
    )
    expect(sorted.map((entry) => entry.id)).toEqual(['t', 'a', 'b'])
  })

  it('relevance is opt-in, explained, and round-trips through the catalog URL', () => {
    expect(normalizeCatalogSort('relevance')).toBe('relevance')
    const explanation = explainCatalogSort('relevance', { hasQuery: true })
    expect(explanation.rule).toContain('3 puncte')
    expect(explanation.noBoost).toContain('nu influențează ordinea')
    expect(explainCatalogSort('relevance', { hasQuery: false }).factors.join(' '))
      .toContain('cele mai noi întâi')
    expect(explainCatalogSort('newest', { hasQuery: true }).factors.join(' '))
      .toContain('nu schimbă ordinea')
    const url = buildCatalogUrl({ ...DEFAULT_CATALOG_STATE, sort: 'relevance', searchQuery: 'garsoniera' })
    expect(url).toContain('sortare=relevanta')
    const parsed = parseCatalogParams(new URLSearchParams(url.split('?')[1] ?? ''))
    expect(parsed.sort).toBe('relevance')
  })
})
