import { describe, expect, it } from 'vitest'
import {
  buildRealEstateAgentJsonLd,
  buildRealEstateListingJsonLd,
  safeJsonLdStringify,
} from './seo-jsonld'
import type { Property } from './types'

describe('seo-jsonld structured data builders', () => {
  it('builds RealEstateAgent organization schema', () => {
    const org = buildRealEstateAgentJsonLd()
    expect(org['@type']).toBe('RealEstateAgent')
    expect(org.name).toBe('HQS Imobiliare')
  })

  it('builds RealEstateListing schema with offer, floorSize, and coordinates and escapes angle brackets', () => {
    const prop = {
      id: 'p1',
      title: 'Apartament <script> Dorobanți',
      slug: 'apartament-dorobanti',
      description: 'Finisaje premium',
      type: 'APARTMENT',
      transaction: 'SALE',
      price: 485000,
      currency: 'EUR',
      areaSqm: 128,
      rooms: 4,
      bathrooms: 2,
      address: 'Str. Marinescu 15',
      zone: 'Dorobanti',
      sector: 'Sector 1',
      city: 'Bucuresti',
      lat: 44.4601,
      lng: 26.0852,
      status: 'PUBLISHED',
      featured: true,
      galleryUrls: '[]',
      createdAt: '2026-07-01T10:00:00Z',
      updatedAt: '2026-07-01T10:00:00Z',
    } as unknown as Property

    const listing = buildRealEstateListingJsonLd(prop)
    expect(listing['@type']).toBe('RealEstateListing')
    expect((listing.offers as Record<string, unknown>).price).toBe(485000)
    expect((listing.floorSize as Record<string, unknown>).unitCode).toBe('MTK')

    const serialized = safeJsonLdStringify(listing)
    expect(serialized).not.toContain('<script>')
    expect(serialized).toContain('\\u003cscript>')
  })
})
