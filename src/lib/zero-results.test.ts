import { describe, expect, it } from 'vitest'
import {
  diagnoseSavedSearchHealth,
  diagnoseZeroResults,
  rescueFiltersFromSavedSearch,
} from './zero-results'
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
  property({ id: 'a', zone: 'Floreasca', price: 120000, rooms: 3 }),
  property({ id: 'b', zone: 'Floreasca', price: 90000, rooms: 2 }),
  property({ id: 'c', zone: 'Militari', price: 80000, rooms: 2, isDemo: true }),
  property({ id: 'd', zone: 'Militari', price: 70000, rooms: 4, status: 'ARCHIVED' }),
]

describe('zero-results rescue (Phase 85)', () => {
  it('identifies the filter that killed results, with real counts', () => {
    const diagnosis = diagnoseZeroResults(catalogue, { zone: 'Dorobanți', rooms: 2 })
    expect(diagnosis.matching).toBe(0)
    expect(diagnosis.likelyCulprit?.id).toBe('zone')
    expect(diagnosis.likelyCulprit?.count).toBe(3)
    expect(diagnosis.likelyCulprit?.realCount).toBe(2)
    expect(diagnosis.likelyCulprit?.demoCount).toBe(1)
    expect(diagnosis.explanation).toContain('2 reale')
    // Archived listing never counts.
    expect(diagnosis.catalogueTotal).toBe(3)
  })

  it('combination-too-narrow is stated, not blamed on one filter', () => {
    const diagnosis = diagnoseZeroResults(catalogue, { zone: 'Floreasca', maxPrice: 50000, rooms: 5 })
    expect(diagnosis.matching).toBe(0)
    expect(diagnosis.relaxations).toEqual([])
    expect(diagnosis.explanation).toContain('combinația lor este prea îngustă')
  })

  it('empty and demo-only catalogues are honest states', () => {
    expect(diagnoseZeroResults([], { zone: 'X' }).explanation).toContain('niciun anunț publicat')
    const demoOnly = diagnoseZeroResults([property({ isDemo: true })], { zone: 'Altundeva' })
    expect(demoOnly.explanation).toContain('doar anunțuri demonstrative')
  })

  it('matching semantics mirror the catalog API (aliases, rooms >=, text)', () => {
    const diagnosis = diagnoseZeroResults(catalogue, {
      type: 'Apartament', transaction: 'Vanzare', rooms: 3, search: 'floreasca',
    })
    expect(diagnosis.matching).toBe(1)
    expect(diagnosis.matchingReal).toBe(1)
  })

  it('saved-search health: healthy/few/zero/demo-only/unknown', () => {
    const search = (filters: Record<string, unknown>) => ({ filters } as never)
    expect(diagnoseSavedSearchHealth(null, search({})).state).toBe('unknown')
    expect(diagnoseSavedSearchHealth(catalogue, search({ selectedZone: 'Floreasca' })).state).toBe('few')
    const zero = diagnoseSavedSearchHealth(catalogue, search({ selectedZone: 'Dorobanți' }))
    expect(zero.state).toBe('zero')
    expect(zero.diagnosis?.likelyCulprit?.id).toBe('zone')
    const demoOnly = diagnoseSavedSearchHealth(catalogue, search({ selectedZone: 'Militari' }))
    expect(demoOnly.state).toBe('demo-only')
    const many = Array.from({ length: 4 }, (_, i) => property({ id: `m${i}` }))
    expect(diagnoseSavedSearchHealth(many, search({})).state).toBe('healthy')
    expect(rescueFiltersFromSavedSearch(search({ selectedZone: 'Floreasca', rooms: 2 })))
      .toEqual({ zone: 'Floreasca', rooms: 2 })
  })
})
