import { describe, expect, it } from 'vitest'
import type { Property } from '@/lib/types'
import {
  formatPropertyUpdatedAt,
  getNearbySearchUrl,
  getPropertyFeatures,
  getPropertyImages,
  getRelatedProperties,
  parseGalleryUrls,
} from './property-details'

const sampleProperty: Property = {
  id: 'p-1',
  title: 'Apartament Luxury 4 Camere cu Vedere spre Parc',
  slug: 'apartament-luxury-4-camere-dorobanti',
  description:
    'Apartament cu finisaje premium, parchet de lemn masiv, sistem smart home, parcare subterană, lift și echipamente Bosch.',
  type: 'APARTMENT',
  transaction: 'SALE',
  price: 485000,
  currency: 'EUR',
  areaSqm: 128,
  rooms: 4,
  bathrooms: 2,
  floor: 3,
  yearBuilt: 1938,
  address: 'Str. Dr. Gheorghe Marinescu 15',
  zone: 'Dorobanti',
  sector: 'Sector 1',
  city: 'București',
  lat: 44.4601,
  lng: 26.0852,
  status: 'PUBLISHED',
  featured: true,
  coverUrl: 'https://example.com/cover.jpg',
  galleryUrls: '["https://example.com/cover.jpg","https://example.com/2.jpg","https://example.com/3.jpg"]',
  pricePerSqm: 3789,
  createdAt: '2026-07-01T10:00:00Z',
  updatedAt: '2026-07-15T10:00:00Z',
}

describe('property-details', () => {
  it('parses valid JSON gallery URLs and deduplicates cover image in getPropertyImages', () => {
    expect(parseGalleryUrls('["a.jpg"," ","b.jpg"]')).toEqual(['a.jpg', 'b.jpg'])
    expect(parseGalleryUrls('invalid')).toEqual([])
    expect(getPropertyImages(sampleProperty)).toEqual([
      'https://example.com/cover.jpg',
      'https://example.com/2.jpg',
      'https://example.com/3.jpg',
    ])
  })

  it('extracts enriched architectural and amenity features without duplicate parking labels', () => {
    const features = getPropertyFeatures(sampleProperty).map((f) => f.label)
    expect(features).toContain('Parcare subterană')
    expect(features).not.toContain('Loc de parcare')
    expect(features).toContain('Imobil cu lift')
    expect(features).toContain('Sistem smart home')
    expect(features).toContain('Parchet din lemn masiv')
    expect(features).toContain('Bucătărie echipată')
    expect(features).toContain('Vedere deschisă')
  })

  it('ranks related PUBLISHED properties by zone, transaction, type, and price proximity', () => {
    const candidates: Property[] = [
      sampleProperty,
      { ...sampleProperty, id: 'p-draft', slug: 'draft', status: 'DRAFT' },
      { ...sampleProperty, id: 'p-far', slug: 'far', zone: 'Militari', price: 140000, featured: false },
      { ...sampleProperty, id: 'p-close', slug: 'close', zone: 'Dorobanti', price: 460000, featured: false },
    ]
    const related = getRelatedProperties(sampleProperty, candidates, 2)
    expect(related.map((p) => p.id)).toEqual(['p-close', 'p-far'])
  })

  it('formats updatedAt in Romanian locale and constructs Google Maps nearby search URLs', () => {
    expect(formatPropertyUpdatedAt('2026-07-15T10:00:00Z')).toContain('2026')
    expect(formatPropertyUpdatedAt('not-a-date')).toBe('Dată neprecizată')
    expect(getNearbySearchUrl('parc', sampleProperty)).toContain('44.4601%2C26.0852')
  })
})
