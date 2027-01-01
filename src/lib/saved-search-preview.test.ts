import { describe, expect, it } from 'vitest'
import { previewSavedSearchMatches } from './saved-search-preview'
import type { Property } from './types'

const property = (patch: Partial<Property>): Property => ({
  id: 'p1', title: 'Apartament', slug: 'p1', description: '', type: 'APARTMENT',
  transaction: 'SALE', price: 100000, currency: 'EUR', areaSqm: 60, rooms: 2,
  bathrooms: 1, floor: 1, yearBuilt: 2000, address: 'Str. X', zone: 'Floreasca',
  sector: 'Sector 1', city: 'București', lat: null, lng: null, status: 'PUBLISHED',
  featured: false, coverUrl: null, galleryUrls: '[]', pricePerSqm: null,
  createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
  ...patch,
})

const catalogue = [
  property({ id: 'a', title: 'Vechi', createdAt: '2026-12-01T00:00:00Z' }),
  property({ id: 'b', title: 'Nou', createdAt: '2026-12-20T00:00:00Z' }),
  property({ id: 'c', title: 'Demo', isDemo: true, createdAt: '2026-12-25T00:00:00Z' }),
  property({ id: 'd', zone: 'Militari' }),
  property({ id: 'e', status: 'ARCHIVED' }),
]

describe('saved-search instant preview (Phase 109)', () => {
  it('counts real/demo separately, examples real-first newest-first', () => {
    const preview = previewSavedSearchMatches(catalogue, { selectedZone: 'Floreasca' })
    expect(preview.state).toBe('matches')
    expect(preview.matchingReal).toBe(2)
    expect(preview.matchingDemo).toBe(1)
    expect(preview.examples.map((e) => e.id)).toEqual(['b', 'a', 'c'])
    expect(preview.examples[2]?.isDemo).toBe(true)
    expect(preview.label).toContain('2 anunțuri reale corespund acum (plus 1 demo)')
    expect(preview.health).toBeNull()
  })

  it('zero matches carry the diagnosis naming the culprit filter', () => {
    const preview = previewSavedSearchMatches(catalogue, { selectedZone: 'Dorobanți' })
    expect(preview.state).toBe('zero')
    expect(preview.examples).toEqual([])
    expect(preview.health?.diagnosis?.likelyCulprit?.id).toBe('zone')
    expect(preview.label).toContain('Niciun anunț nu corespunde acum')
  })

  it('demo-only matches are never presented as real', () => {
    const preview = previewSavedSearchMatches(
      [property({ id: 'x', isDemo: true })], { selectedZone: 'Floreasca' },
    )
    expect(preview.state).toBe('demo-only')
    expect(preview.matchingReal).toBe(0)
    expect(preview.label).toContain('doar 1 demo')
  })

  it('unloaded catalogue is unknown, not zero', () => {
    const preview = previewSavedSearchMatches(null, {})
    expect(preview.state).toBe('unknown')
    expect(preview.label).toContain('nu pot fi calculate încă')
  })
})
