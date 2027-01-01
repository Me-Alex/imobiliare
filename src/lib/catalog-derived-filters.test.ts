import { describe, expect, it } from 'vitest'
import {
  applyDerivedFilters, pricePerRoom, pricePerSqmComputed, totalMonthlyCost,
} from './catalog-derived-filters'
import { parseCatalogParams, serializeCatalogParams, DEFAULT_CATALOG_STATE } from './catalog-url'
import type { Property } from './types'

const property = (patch: Partial<Property>): Property => ({
  id: 'p1', title: 'Apartament', slug: 'p1', description: '', type: 'APARTMENT',
  transaction: 'RENT', price: 600, currency: 'EUR', areaSqm: 60, rooms: 3,
  bathrooms: 1, floor: 1, yearBuilt: 2000, address: 'Str. X', zone: 'Floreasca',
  sector: 'Sector 1', city: 'București', lat: null, lng: null, status: 'PUBLISHED',
  featured: false, coverUrl: null, galleryUrls: '[]', pricePerSqm: null,
  createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
  ...patch,
})

describe('derived catalog filters (Phase 111)', () => {
  it('computes per-room / per-m² only from real fields', () => {
    expect(pricePerRoom(property({}))).toBe(200)
    expect(pricePerRoom(property({ rooms: 0 }))).toBeNull()
    expect(pricePerSqmComputed(property({}))).toBe(10)
    expect(pricePerSqmComputed(property({ areaSqm: 0 }))).toBeNull()
  })

  it('total monthly cost: rent + declared costs, same currency only', () => {
    expect(totalMonthlyCost(property({ monthlyCosts: 150, monthlyCostsCurrency: 'EUR' }))).toBe(750)
    expect(totalMonthlyCost(property({ monthlyCosts: 0, monthlyCostsCurrency: 'EUR' }))).toBe(600)
    expect(totalMonthlyCost(property({}))).toBeNull() // undeclared ≠ 0
    expect(totalMonthlyCost(property({ monthlyCosts: 700, monthlyCostsCurrency: 'RON' }))).toBeNull()
    expect(totalMonthlyCost(property({
      transaction: 'SALE', price: 120000, monthlyCosts: 150, monthlyCostsCurrency: 'EUR',
    }))).toBeNull()
  })

  it('unknowns are excluded and counted separately from over-cap', () => {
    const list = [
      property({ id: 'ok', monthlyCosts: 100, monthlyCostsCurrency: 'EUR' }),
      property({ id: 'unknown' }),
      property({ id: 'over', price: 900, monthlyCosts: 100, monthlyCostsCurrency: 'EUR' }),
    ]
    const result = applyDerivedFilters(list, {
      maxPricePerRoom: null, maxPricePerSqm: null, maxTotalMonthlyCost: 800,
    })
    expect(result.properties.map((p) => p.id)).toEqual(['ok'])
    expect(result.excludedUnknown).toBe(1)
    expect(result.excludedOverCap).toBe(1)
  })

  it('URL params round-trip and invalid values fall back to null', () => {
    const state = parseCatalogParams(new URLSearchParams(
      'pret-camera-max=250&pret-mp-max=12&cost-lunar-max=800',
    ))
    expect(state.maxPricePerRoom).toBe(250)
    expect(state.maxPricePerSqm).toBe(12)
    expect(state.maxTotalMonthlyCost).toBe(800)
    const params = serializeCatalogParams({ ...DEFAULT_CATALOG_STATE, ...state })
    expect(params.get('pret-camera-max')).toBe('250')
    expect(params.get('cost-lunar-max')).toBe('800')
    const bad = parseCatalogParams(new URLSearchParams('pret-camera-max=-5&pret-mp-max=abc'))
    expect(bad.maxPricePerRoom).toBeNull()
    expect(bad.maxPricePerSqm).toBeNull()
    expect(serializeCatalogParams(DEFAULT_CATALOG_STATE).toString()).toBe('')
  })
})
