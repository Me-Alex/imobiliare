import type { Property } from '@/lib/types'
import { getPropertyImages } from '@/lib/property-details'

const DEFAULT_SITE_URL = 'https://hqsimobiliare.ro'

function getSiteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '')
}

export function safeJsonLdStringify(payload: Record<string, unknown>): string {
  return JSON.stringify(payload).replace(/</g, '\\u003c')
}

export function buildRealEstateAgentJsonLd(): Record<string, unknown> {
  const siteUrl = getSiteUrl()
  return {
    '@context': 'https://schema.org',
    '@type': 'RealEstateAgent',
    name: 'HQS Imobiliare',
    url: siteUrl,
    logo: `${siteUrl}/icons/icon-512.png`,
    description:
      'Platformă imobiliară pentru București: proprietăți verificate, analiză de piață în timp real, programare vizionări și semnare electronică a documentelor.',
    areaServed: {
      '@type': 'City',
      name: 'București',
      addressCountry: 'RO',
    },
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'București',
      addressCountry: 'RO',
    },
    priceRange: '€€€',
  }
}

export function buildRealEstateListingJsonLd(property: Property): Record<string, unknown> {
  const siteUrl = getSiteUrl()
  const url = `${siteUrl}/proprietati/${encodeURIComponent(property.slug)}`
  const images = getPropertyImages(property)

  return {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: property.title,
    description: property.description,
    url,
    image: images,
    datePosted: property.createdAt,
    offers: {
      '@type': 'Offer',
      price: property.price,
      priceCurrency: property.currency || 'EUR',
      availability: 'https://schema.org/InStock',
      url,
      businessFunction:
        property.transaction === 'RENT'
          ? 'http://purl.org/goodrelations/v1#LeaseOut'
          : 'http://purl.org/goodrelations/v1#Sell',
    },
    contentLocation: {
      '@type': 'Place',
      name: `${property.zone}, București`,
      address: {
        '@type': 'PostalAddress',
        streetAddress: property.address,
        addressLocality: property.city || 'București',
        addressRegion: property.sector || property.zone,
        addressCountry: 'RO',
      },
      ...(property.lat != null && property.lng != null
        ? {
            geo: {
              '@type': 'GeoCoordinates',
              latitude: property.lat,
              longitude: property.lng,
            },
          }
        : {}),
    },
    floorSize: {
      '@type': 'QuantitativeValue',
      value: property.areaSqm,
      unitCode: 'MTK',
    },
    ...(property.rooms > 0 ? { numberOfRooms: property.rooms } : {}),
    ...(property.bathrooms > 0 ? { numberOfBathroomsTotal: property.bathrooms } : {}),
  }
}
