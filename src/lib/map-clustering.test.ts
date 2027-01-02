import { describe, expect, it } from 'vitest'
import {
  clusterPoints,
  hasExactCoordinates,
  isPointInBounds,
  resolvePropertyCoordinates,
} from './map-clustering'
import type { Property } from './types'

function makeProperty(overrides: Partial<Property>): Property {
  return {
    id: 'prop-1',
    title: 'Apartament 3 camere Cotroceni',
    slug: 'apartament-3-camere-cotroceni',
    description: 'Descriere test',
    type: 'APARTMENT',
    transaction: 'SALE',
    price: 245000,
    currency: 'EUR',
    pricePerSqm: 2663,
    areaSqm: 92,
    rooms: 3,
    bathrooms: 2,
    floor: 2,
    yearBuilt: 2021,
    address: 'Str. Doctor Lister 12',
    zone: 'Cotroceni',
    sector: 'Sector 5',
    city: 'București',
    lat: 44.435,
    lng: 26.075,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('map-clustering and coordinate resolution', () => {
  it('preserves exact GPS coordinates when present', () => {
    const resolved = resolvePropertyCoordinates(makeProperty({ lat: 44.463, lng: 26.091 }))
    expect(resolved.isExactLocation).toBe(true)
    expect(resolved.resolvedLat).toBe(44.463)
    expect(resolved.resolvedLng).toBe(26.091)
    expect(hasExactCoordinates(0, 0)).toBe(false)
  })

  it('falls back to Bucharest neighborhood centers (including Cotroceni and diacritics) when lat/lng are null', () => {
    const cotroceni = resolvePropertyCoordinates(
      makeProperty({ id: 'cot-1', zone: 'Cotroceni', lat: null, lng: null }),
    )
    expect(cotroceni.isExactLocation).toBe(false)
    expect(cotroceni.resolvedLat).toBeGreaterThan(44.42)
    expect(cotroceni.resolvedLat).toBeLessThan(44.45)

    const dorobanti = resolvePropertyCoordinates(
      makeProperty({ id: 'dor-1', zone: 'Dorobanți', lat: null, lng: null }),
    )
    expect(dorobanti.isExactLocation).toBe(false)
    expect(dorobanti.resolvedLat).toBeGreaterThan(44.45)
  })

  it('clusters nearby points below zoom 15 while keeping highlighted pin separate', () => {
    const p1 = resolvePropertyCoordinates(makeProperty({ id: 'p1', lat: 44.463, lng: 26.091 }))
    const p2 = resolvePropertyCoordinates(makeProperty({ id: 'p2', lat: 44.4635, lng: 26.0915 }))
    const p3 = resolvePropertyCoordinates(makeProperty({ id: 'p3', lat: 44.419, lng: 26.158 }))

    const grouped = clusterPoints([p1, p2, p3], 12)
    expect(grouped.clusters.length).toBe(1)
    expect(grouped.clusters[0]?.members.map((m) => m.id)).toEqual(['p1', 'p2'])
    expect(grouped.singles.map((s) => s.id)).toEqual(['p3'])

    const withHighlight = clusterPoints([p1, p2, p3], 12, { highlightedId: 'p1' })
    expect(withHighlight.clusters.length).toBe(0)
    expect(withHighlight.singles.length).toBe(3)
  })

  it('checks viewport bounds accurately', () => {
    expect(
      isPointInBounds(44.435, 26.075, {
        south: 44.4,
        west: 26.0,
        north: 44.5,
        east: 26.2,
      }),
    ).toBe(true)
    expect(
      isPointInBounds(44.6, 26.075, {
        south: 44.4,
        west: 26.0,
        north: 44.5,
        east: 26.2,
      }),
    ).toBe(false)
  })
})
