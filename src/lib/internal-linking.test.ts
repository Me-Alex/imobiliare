import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildInternalLinks,
  countRealListingsByZone,
  MIN_ZONE_INDEX_LISTINGS,
  qualifyingZones,
  zoneIndexable,
} from './internal-linking'
import { buildSitemapEntries } from './seo'
import { languageAlternates } from './i18n'
import type { Property, Zone } from './types'

function property(overrides: Partial<Property>): Property {
  return {
    id: overrides.slug ?? 'id',
    title: 'Anunț',
    slug: 'anunt',
    description: '',
    type: 'apartament',
    transaction: 'vanzare',
    price: 100000,
    currency: 'EUR',
    areaSqm: 50,
    rooms: 2,
    bathrooms: 1,
    floor: null,
    yearBuilt: null,
    address: '',
    zone: 'Dorobanți',
    sector: null,
    city: 'București',
    lat: null,
    lng: null,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '',
    pricePerSqm: null,
    ...overrides,
  } as Property
}

const dorobanti = { slug: 'dorobanti', name: 'Dorobanți' } as Zone
const titan = { slug: 'titan', name: 'Titan' } as Zone

const saleInDorobanti = [1, 2, 3].map((n) =>
  property({ slug: `d-${n}`, zone: 'Dorobanți', updatedAt: '2026-12-20T00:00:00Z' }),
)

describe('thin zone guard (Phase 95)', () => {
  it('zone needs n>=3 real published listings to be indexable', () => {
    expect(MIN_ZONE_INDEX_LISTINGS).toBe(3)
    expect(zoneIndexable(dorobanti, 2)).toBe(false)
    expect(zoneIndexable(dorobanti, 3)).toBe(true)
    expect(zoneIndexable({ ...dorobanti, isDemo: true }, 10)).toBe(false)
    expect(zoneIndexable(dorobanti, 10, { catalogueIsDemo: true })).toBe(false)
  })

  it('counts dedupe slugs and exclude demo/unpublished', () => {
    const properties = [
      ...saleInDorobanti,
      property({ slug: 'd-1', zone: 'Dorobanți' }),
      property({ slug: 'demo-1', zone: 'Dorobanți', isDemo: true }),
      property({ slug: 'draft-1', zone: 'Dorobanți', status: 'DRAFT' }),
      property({ slug: 't-1', zone: 'Titan' }),
    ]
    const counts = countRealListingsByZone(properties, [dorobanti, titan])
    expect(counts.get('dorobanti')).toBe(3)
    expect(counts.get('titan')).toBe(1)
    expect(
      countRealListingsByZone(properties, [dorobanti], { catalogueIsDemo: true }).size,
    ).toBe(0)
  })

  it('qualifyingZones excludes thin zones and carries lastModified', () => {
    const properties = [...saleInDorobanti, property({ slug: 't-1', zone: 'Titan' })]
    const qualifying = qualifyingZones(properties, [dorobanti, titan])
    expect(qualifying.map((entry) => entry.zone.slug)).toEqual(['dorobanti'])
    expect(qualifying[0]?.realCount).toBe(3)
    expect(qualifying[0]?.lastModified?.toISOString()).toBe('2026-12-20T00:00:00.000Z')
  })

  it('sitemap contains qualifying zone RO+EN, never the thin zone', () => {
    const properties = [...saleInDorobanti, property({ slug: 't-1', zone: 'Titan' })]
    const sitemapZones = qualifyingZones(properties, [dorobanti, titan]).map(
      (entry) => entry.zone,
    )
    const urls = buildSitemapEntries(properties, sitemapZones, 'https://example.test').map(
      (entry) => entry.url,
    )
    expect(urls).toContain('https://example.test/zone/dorobanti')
    expect(urls).toContain('https://example.test/en/zones/dorobanti')
    expect(urls).not.toContain('https://example.test/zone/titan')
    expect(urls).not.toContain('https://example.test/en/zones/titan')
  })
})

describe('inventory-backed internal links (Phase 95)', () => {
  it('links zones/projects/guides only where real listings back them', () => {
    const properties = [
      ...saleInDorobanti.map((p) => ({ ...p, projectName: 'Proiect Test' })),
      property({ slug: 't-1', zone: 'Titan', transaction: 'inchiriere' }),
    ]
    const links = buildInternalLinks({
      properties: properties as Property[],
      zones: [dorobanti, titan],
      locale: 'ro',
    })
    expect(links.zoneLinks).toEqual([
      { label: 'Dorobanți', path: '/zone/dorobanti', count: 3 },
    ])
    expect(links.projectLinks).toHaveLength(1)
    expect(links.projectLinks[0]?.count).toBe(3)
    // Sale-backed guides link; renting guide does not (only 1 rental).
    const guidePaths = links.guideLinks.map((link) => link.path)
    expect(guidePaths).toContain('/ghiduri/proces-cumparare')
    expect(guidePaths).not.toContain('/ghiduri/inchiriere')
    expect(links.guideLinks.every((link) => link.count >= 3)).toBe(true)
  })

  it('demo catalogue backs nothing; current zone excluded', () => {
    const demo = buildInternalLinks({
      properties: saleInDorobanti,
      zones: [dorobanti],
      locale: 'en',
      catalogueIsDemo: true,
    })
    expect(demo).toEqual({ zoneLinks: [], projectLinks: [], guideLinks: [] })
    const excluded = buildInternalLinks({
      properties: saleInDorobanti,
      zones: [dorobanti],
      locale: 'en',
      excludeZoneSlug: 'dorobanti',
    })
    expect(excluded.zoneLinks).toEqual([])
  })
})

describe('sitemap/hreflang wiring guards (Phase 95)', () => {
  const read = (relative: string) =>
    readFileSync(path.join(process.cwd(), relative), 'utf8')

  it('sitemap route filters zones through qualifyingZones', () => {
    expect(read('src/app/sitemap.ts')).toContain('qualifyingZones(')
  })

  it('RO and EN zone pages apply the thin guard and render backed links', () => {
    for (const file of ['src/app/zone/[slug]/page.tsx', 'src/app/en/zones/[slug]/page.tsx']) {
      const text = read(file)
      expect(text).toContain('zoneIndexable(')
      expect(text).toContain('InternalLinksSection')
      expect(text).toContain('index: false')
    }
  })

  it('hreflang alternates pair RO/EN with x-default on Romanian', () => {
    expect(languageAlternates('/zone/dorobanti', '/en/zones/dorobanti')).toEqual({
      languages: {
        ro: '/zone/dorobanti',
        en: '/en/zones/dorobanti',
        'x-default': '/zone/dorobanti',
      },
    })
  })
})
