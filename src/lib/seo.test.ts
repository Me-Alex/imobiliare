import { describe, expect, it } from 'vitest'
import { buildSitemapEntries, itemListJsonLd, jsonLdScript, propertyJsonLd, siteUrl, zoneJsonLd } from './seo'
import type { Property, Zone } from './types'

const base = 'https://example.test'
const property = {
  slug: 'apt-1', title: 'Apartament <script>', description: 'Desc', price: 100000,
  currency: 'EUR', areaSqm: 60, rooms: 2, address: 'Str. X 1', city: 'București',
  lat: 44.4, lng: 26.1, coverUrl: 'https://img.test/a.jpg',
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-02-01T00:00:00Z',
} as Property
const zone = { slug: 'dorobanti', name: 'Dorobanți', sector: 'Sector 1', description: 'Zonă' } as Zone

describe('seo builders', () => {
  it('siteUrl trims trailing slash and falls back', () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: 'https://a.test/' })).toBe('https://a.test')
    expect(siteUrl({})).toBe('https://hqsimobiliare.ro')
  })
  it('siteUrl rejects malformed values instead of crashing or leaking paths', () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: 'hqs.example.ro' })).toBe('https://hqsimobiliare.ro')
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: 'not a url' })).toBe('https://hqsimobiliare.ro')
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: 'ftp://a.test' })).toBe('https://hqsimobiliare.ro')
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: 'https://a.test/ro/?x=1' })).toBe('https://a.test')
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: '   ' })).toBe('https://hqsimobiliare.ro')
  })
  it('property JSON-LD carries real price, no rating, escaped script', () => {
    const ld = propertyJsonLd(property, base) as { offers: { price: number } }
    expect(ld.offers.price).toBe(100000)
    expect(JSON.stringify(ld)).not.toContain('aggregateRating')
    expect(jsonLdScript(ld)).not.toContain('<script>')
  })
  it('demo records never enter structured data', () => {
    expect(propertyJsonLd({ ...property, isDemo: true }, base)).toBeNull()
    expect(zoneJsonLd({ ...zone, isDemo: true }, base)).toBeNull()
    expect(zoneJsonLd(zone, base)).toMatchObject({ '@type': 'Place' })
  })
  it('item list positions are 1-based with absolute urls', () => {
    const ld = itemListJsonLd('Proprietăți', '/proprietati', [{ name: 'A', path: '/proprietati/a' }], base) as {
      mainEntity: { itemListElement: { position: number; url: string }[] }
    }
    expect(ld.mainEntity.itemListElement[0]).toMatchObject({ position: 1, url: `${base}/proprietati/a` })
  })
  it('sitemap: static + real only, record lastModified, deduped', () => {
    const entries = buildSitemapEntries(
      [property, { ...property, slug: 'demo-1', isDemo: true }, property],
      [zone, { ...zone, slug: 'demo-zone', isDemo: true }],
      base,
    )
    const urls = entries.map((e) => e.url)
    expect(urls).toContain(`${base}/proprietati/apt-1`)
    expect(urls).toContain(`${base}/zone/dorobanti`)
    expect(urls.some((u) => u.includes('demo'))).toBe(false)
    expect(new Set(urls).size).toBe(urls.length)
    expect(entries.find((e) => e.url.endsWith('apt-1'))?.lastModified?.toISOString())
      .toBe('2026-02-01T00:00:00.000Z')
    expect(entries.find((e) => e.url === `${base}/`)?.lastModified).toBeUndefined()
  })
})
