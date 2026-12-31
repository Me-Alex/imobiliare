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

/**
 * Person JSON-LD for an opted-in public agent profile (Phase 10 slice 1).
 * Only fields the agent chose to publish; never email/phone, and no
 * rating/review aggregate — we have no verified source for one.
 */
export function agentPersonJsonLd(
  agent: {
    slug: string
    name: string
    role: 'AGENT' | 'ADMIN'
    avatarUrl: string | null
    bio: string | null
    companyName: string | null
  },
  base = siteUrl(),
): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: agent.name,
    url: `${base}/agenti/${agent.slug}`,
    jobTitle: agent.role === 'ADMIN' ? 'Administrator' : 'Agent imobiliar',
    ...(agent.avatarUrl ? { image: agent.avatarUrl } : {}),
    ...(agent.bio ? { description: agent.bio } : {}),
    worksFor: {
      '@type': 'Organization',
      name: agent.companyName || 'HQS Imobiliare',
      url: base,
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

export interface ArticleJsonLdInput {
  title: string
  description: string
  /** Locale-relative path, e.g. /ghiduri/proces-cumparare. */
  path: string
  locale: 'ro' | 'en'
  /** Real first-publication date (ISO yyyy-mm-dd); never "now". */
  publishedAt: string
}

/**
 * Article JSON-LD for editorial guides (Phase 27). Only facts the
 * guide itself carries: no image (none exists), no author person
 * (the platform publishes it), no rating or review aggregate.
 */
export function articleJsonLd(input: ArticleJsonLdInput, base = siteUrl()): object {
  const url = `${base}${input.path}`
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.title,
    description: input.description,
    url,
    mainEntityOfPage: url,
    inLanguage: input.locale === 'en' ? 'en-GB' : 'ro-RO',
    datePublished: input.publishedAt,
    dateModified: input.publishedAt,
    author: { '@type': 'Organization', name: 'HQS Imobiliare', url: base },
    publisher: { '@type': 'Organization', name: 'HQS Imobiliare', url: base },
    isPartOf: { '@type': 'WebSite', name: 'HQS Imobiliare', url: base },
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
  { path: '/agenti', priority: 0.6, changeFrequency: 'weekly' },
  // Agent leaderboard (Phase 56); opt-in agents, per-metric rankings.
  { path: '/agenti/clasament', priority: 0.5, changeFrequency: 'weekly' },
  // Projects index (Phase 31); detail paths only for n>=3 groups below.
  { path: '/proiecte', priority: 0.6, changeFrequency: 'weekly' },
  // Zone price index (Phase 32); one page, anchors per zone.
  { path: '/indice-preturi', priority: 0.6, changeFrequency: 'weekly' },
  // Rent index (Phase 65); recorded rents + asking snapshot, kept apart.
  { path: '/indice-chirii', priority: 0.6, changeFrequency: 'weekly' },
  // Energy/cost transparency (Phase 66); declared fields, unknowns counted.
  { path: '/transparenta-costuri', priority: 0.6, changeFrequency: 'weekly' },
  // Monthly market report (Phase 47); one generator page, ?luna= variants
  // canonicalise to it.
  { path: '/raport-piata', priority: 0.6, changeFrequency: 'monthly' },
  // Price-drop board (Phase 57); ?zile=90 canonicalises to the base path.
  { path: '/reduceri-pret', priority: 0.6, changeFrequency: 'weekly' },
  { path: '/despre-noi', priority: 0.5, changeFrequency: 'monthly' },
  { path: '/contact', priority: 0.5, changeFrequency: 'monthly' },
  // English read-only foundation (Phase 9 slice 2).
  { path: '/en', priority: 0.6, changeFrequency: 'weekly' },
  { path: '/en/properties', priority: 0.6, changeFrequency: 'weekly' },
  { path: '/en/zones', priority: 0.6, changeFrequency: 'weekly' },
  { path: '/en/calculator', priority: 0.5, changeFrequency: 'monthly' },
  // Editorial guides (Phase 27); guides.test.ts asserts this list
  // stays in sync with src/lib/guides.ts.
  { path: '/ghiduri', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/ghiduri/proces-cumparare', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/ghiduri/costuri-achizitie', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/ghiduri/alegerea-zonei', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/ghiduri/inchiriere', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/ghiduri/vanzare', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/en/guides', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/en/guides/buying-process', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/en/guides/acquisition-costs', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/en/guides/choosing-a-zone', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/en/guides/renting', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/en/guides/selling', priority: 0.6, changeFrequency: 'monthly' },
]

/**
 * Static public routes plus real (non-demo) listings and zones.
 * Listing lastModified comes from the record, never from "now".
 */
export function buildSitemapEntries(
  properties: Pick<Property, 'slug' | 'updatedAt' | 'isDemo'>[],
  zones: Pick<Zone, 'slug' | 'isDemo'>[],
  base = siteUrl(),
  agents: { slug: string }[] = [],
  // Phase 18: only qualifying (n>=3 real) zone+type combos, computed by
  // programmatic-seo.ts — ineligible combos never reach this list.
  zoneTypePaths: { ro: string; en: string; lastModified?: Date }[] = [],
  // Phase 31: only qualifying (n>=3 real) project groups, computed by
  // projects.ts — demo/thin groups never reach this list.
  projectPaths: { path: string; lastModified?: Date }[] = [],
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
  // Only opted-in public agent profiles reach this list (RPC-enforced).
  for (const agent of agents) {
    if (!agent.slug) continue
    push({ url: `${base}/agenti/${agent.slug}`, changeFrequency: 'weekly', priority: 0.6 })
  }
  for (const zone of zones) {
    if (zone.isDemo || !zone.slug) continue
    push({ url: `${base}/zone/${zone.slug}`, changeFrequency: 'weekly', priority: 0.7 })
    push({ url: `${base}/en/zones/${zone.slug}`, changeFrequency: 'weekly', priority: 0.6 })
  }
  for (const combo of zoneTypePaths) {
    const modified =
      combo.lastModified && !Number.isNaN(combo.lastModified.getTime())
        ? combo.lastModified
        : undefined
    push({
      url: `${base}${combo.ro}`,
      ...(modified ? { lastModified: modified } : {}),
      changeFrequency: 'weekly',
      priority: 0.7,
    })
    push({
      url: `${base}${combo.en}`,
      ...(modified ? { lastModified: modified } : {}),
      changeFrequency: 'weekly',
      priority: 0.6,
    })
  }
  for (const project of projectPaths) {
    const modified =
      project.lastModified && !Number.isNaN(project.lastModified.getTime())
        ? project.lastModified
        : undefined
    push({
      url: `${base}${project.path}`,
      ...(modified ? { lastModified: modified } : {}),
      changeFrequency: 'weekly',
      priority: 0.7,
    })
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
