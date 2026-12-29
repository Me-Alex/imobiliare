/**
 * Pure SEO builders: JSON-LD and sitemap entries.
 *
 * Honesty rules (Phase 4 slice 3): demo listings/zones never enter
 * structured data or the sitemap, and no price/rating is emitted that
 * is not present on the source record.
 */
import type { Property, Zone } from './types'

export const DEFAULT_SITE_URL =
  'https://hqs-imobiliare.floreaalexandru2002.workers.dev'

export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim()
  if (!configured) return DEFAULT_SITE_URL
  try {
    const url = new URL(configured)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return DEFAULT_SITE_URL
    // Origin only: a stray path/query in the variable must not leak into
    // canonical, sitemap or JSON-LD URLs.
    return url.origin
  } catch {
    // A malformed NEXT_PUBLIC_SITE_URL must not crash the build
    // (metadataBase) or poison every absolute URL; fall back honestly.
    return DEFAULT_SITE_URL
  }
}

/** Escape a JSON-LD payload for safe inline <script> embedding. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

export function propertyJsonLd(property: Property, base = siteUrl()): object | null {
  if (property.isDemo) return null
  const url = `${base}/proprietati/${property.slug}`
  return {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: property.title,
    description: property.description || undefined,
    url,
    datePosted: property.createdAt || undefined,
    ...(property.coverUrl ? { image: property.coverUrl } : {}),
    offers: {
      '@type': 'Offer',
      price: property.price,
      priceCurrency: property.currency || 'EUR',
      availability: 'https://schema.org/InStock',
      url,
    },
    ...(property.areaSqm > 0
      ? { floorSize: { '@type': 'QuantitativeValue', value: property.areaSqm, unitCode: 'MTK' } }
      : {}),
    ...(property.rooms ? { numberOfRooms: property.rooms } : {}),
    address: {
      '@type': 'PostalAddress',
      streetAddress: property.address || undefined,
      addressLocality: property.city || 'București',
      addressCountry: 'RO',
    },
    ...(property.lat != null && property.lng != null
      ? { geo: { '@type': 'GeoCoordinates', latitude: property.lat, longitude: property.lng } }
      : {}),
  }
}

export function zoneJsonLd(zone: Zone, base = siteUrl()): object | null {
  if (zone.isDemo) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'Place',
    name: `${zone.name}, București`,
    description: zone.description || undefined,
    url: `${base}/zone/${zone.slug}`,
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'București',
      addressRegion: zone.sector || undefined,
      addressCountry: 'RO',
    },
  }
}

export function itemListJsonLd(
  name: string,
  path: string,
  items: { name: string; path: string }[],
  base = siteUrl(),
): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    url: `${base}${path}`,
    isPartOf: { '@type': 'WebSite', name: 'HQS Imobiliare', url: base },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: items.length,
      itemListElement: items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        url: `${base}${item.path}`,
      })),
    },
  }
}

export interface SitemapEntry {
  url: string
  lastModified?: Date
  changeFrequency: 'daily' | 'weekly' | 'monthly'
  priority: number
}

const STATIC_ROUTES: { path: string; priority: number; changeFrequency: SitemapEntry['changeFrequency'] }[] = [
  { path: '/', priority: 1, changeFrequency: 'daily' },
  { path: '/proprietati', priority: 0.9, changeFrequency: 'daily' },
  { path: '/zone', priority: 0.8, changeFrequency: 'weekly' },
  { path: '/analiza-piata', priority: 0.7, changeFrequency: 'weekly' },
  { path: '/servicii', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/evaluare', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/calculator-ipotecar', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/despre-noi', priority: 0.5, changeFrequency: 'monthly' },
  { path: '/contact', priority: 0.5, changeFrequency: 'monthly' },
  // English read-only foundation (Phase 9 slice 2).
  { path: '/en', priority: 0.6, changeFrequency: 'weekly' },
  { path: '/en/properties', priority: 0.6, changeFrequency: 'weekly' },
]

/**
 * Static public routes plus real (non-demo) listings and zones.
 * Listing lastModified comes from the record, never from "now".
 */
export function buildSitemapEntries(
  properties: Pick<Property, 'slug' | 'updatedAt' | 'isDemo'>[],
  zones: Pick<Zone, 'slug' | 'isDemo'>[],
  base = siteUrl(),
): SitemapEntry[] {
  const seen = new Set<string>()
  const entries: SitemapEntry[] = []
  const push = (entry: SitemapEntry) => {
    if (seen.has(entry.url)) return
    seen.add(entry.url)
    entries.push(entry)
  }
  for (const route of STATIC_ROUTES) {
    push({ url: `${base}${route.path}`, changeFrequency: route.changeFrequency, priority: route.priority })
  }
  for (const zone of zones) {
    if (zone.isDemo || !zone.slug) continue
    push({ url: `${base}/zone/${zone.slug}`, changeFrequency: 'weekly', priority: 0.7 })
  }
  for (const property of properties) {
    if (property.isDemo || !property.slug) continue
    const modified = property.updatedAt ? new Date(property.updatedAt) : undefined
    push({
      url: `${base}/proprietati/${property.slug}`,
      ...(modified && !Number.isNaN(modified.getTime()) ? { lastModified: modified } : {}),
      changeFrequency: 'weekly',
      priority: 0.8,
    })
  }
  return entries
}
