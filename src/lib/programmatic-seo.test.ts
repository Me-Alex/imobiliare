import { describe, expect, it } from 'vitest'
import {
  MIN_ZONE_TYPE_LISTINGS,
  evaluateZoneType,
  qualifyingZoneTypeCombos,
  zoneTypeJsonLd,
  zoneTypeMetadata,
  zoneTypeSegment,
  zoneTypeSegmentForType,
  zoneTypeSitemapPaths,
} from './programmatic-seo'
import { buildSitemapEntries } from './seo'
import { counterpartPath } from './i18n'
import type { Property, Zone } from './types'

const zone = { slug: 'dorobanti', name: 'Dorobanți', sector: 'Sector 1' } as Zone
const otherZone = { slug: 'militari', name: 'Militari', sector: 'Sector 6' } as Zone

let seq = 0
function listing(overrides: Partial<Property> = {}): Property {
  seq += 1
  return {
    slug: `apt-${seq}`,
    title: `Apartament ${seq}`,
    type: 'Apartament',
    transaction: 'Vanzare',
    price: 100000,
    currency: 'EUR',
    areaSqm: 50,
    rooms: 2,
    zone: 'Dorobanti',
    city: 'București',
    status: 'PUBLISHED',
    updatedAt: '2026-02-01T00:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  } as Property
}
const three = () => [
  listing({ price: 100000, areaSqm: 50 }),
  listing({ price: 150000, areaSqm: 50 }),
  listing({ price: 200000, areaSqm: 50, updatedAt: '2026-03-01T00:00:00Z' }),
]

describe('zone+type segments', () => {
  it('maps RO, EN and legacy type values, diacritics and underscores included', () => {
    expect(zoneTypeSegmentForType('Apartament')?.segment).toBe('apartamente')
    expect(zoneTypeSegmentForType('APARTMENT')?.segment).toBe('apartamente')
    expect(zoneTypeSegmentForType('Casă')?.segment).toBe('case')
    expect(zoneTypeSegmentForType('HOUSE')?.segment).toBe('case')
    expect(zoneTypeSegmentForType('Spațiu Comercial')?.segment).toBe('spatii-comerciale')
    expect(zoneTypeSegmentForType('Comercial')?.segment).toBe('spatii-comerciale')
    expect(zoneTypeSegmentForType('Apartament Nou')?.segment).toBe('apartamente-noi')
    expect(zoneTypeSegmentForType('Garsoniera')?.segment).toBe('garsoniere')
  })
  it('unknown types and unknown segments get no page', () => {
    expect(zoneTypeSegmentForType('Penthouse')).toBeNull()
    expect(zoneTypeSegmentForType('')).toBeNull()
    expect(zoneTypeSegmentForType(null)).toBeNull()
    expect(zoneTypeSegment('penthouse-uri')).toBeNull()
    expect(zoneTypeSegment('apartamente')?.roPlural).toBe('Apartamente')
    expect(evaluateZoneType(three(), zone, 'penthouse-uri')).toBeNull()
  })
  it('hreflang counterpart resolves the combo pair', () => {
    expect(counterpartPath('/zone/dorobanti/apartamente', 'en')).toBe(
      '/en/zones/dorobanti/apartamente',
    )
    expect(counterpartPath('/en/zones/dorobanti/apartamente', 'ro')).toBe(
      '/zone/dorobanti/apartamente',
    )
  })
})

describe('zone+type eligibility', () => {
  it('eligible at n=3 real published, with computed median and n', () => {
    const combo = evaluateZoneType(three(), zone, 'apartamente')!
    expect(combo.eligible).toBe(true)
    expect(combo.realCount).toBe(3)
    expect(combo.saleSample).toBe(3)
    expect(combo.medianSalePricePerSqm).toBe(3000)
    expect(combo.medianSalePrice).toBe(150000)
    expect(combo.lastModified?.toISOString()).toBe('2026-03-01T00:00:00.000Z')
  })
  it('ineligible below the floor (n=2), median hidden', () => {
    const combo = evaluateZoneType(three().slice(0, 2), zone, 'apartamente')!
    expect(combo.eligible).toBe(false)
    expect(combo.ineligibility).toBe('insufficient-listings')
    expect(combo.medianSalePricePerSqm).toBeNull()
    expect(MIN_ZONE_TYPE_LISTINGS).toBe(3)
  })
  it('demo listings are excluded and counted, never padding n', () => {
    const combo = evaluateZoneType(
      [...three().slice(0, 2), listing({ isDemo: true }), listing({ isDemo: true })],
      zone,
      'apartamente',
    )!
    expect(combo.realCount).toBe(2)
    expect(combo.demoExcluded).toBe(2)
    expect(combo.eligible).toBe(false)
    expect(combo.listings.every((p) => !p.isDemo)).toBe(true)
  })
  it('a demo catalogue flag excludes everything even without row flags', () => {
    const combo = evaluateZoneType(three(), zone, 'apartamente', { catalogueIsDemo: true })!
    expect(combo.realCount).toBe(0)
    expect(combo.demoExcluded).toBe(3)
    expect(combo.eligible).toBe(false)
  })
  it('unpublished and duplicate-slug rows do not inflate n', () => {
    const rows = three()
    const combo = evaluateZoneType(
      [rows[0]!, rows[1]!, { ...rows[1]! }, listing({ status: 'DRAFT' })],
      zone,
      'apartamente',
    )!
    expect(combo.realCount).toBe(2)
    expect(combo.unpublishedExcluded).toBe(1)
    expect(combo.eligible).toBe(false)
  })
  it('demo zone is never eligible; other zones/types do not leak in', () => {
    expect(evaluateZoneType(three(), { ...zone, isDemo: true }, 'apartamente')!.ineligibility).toBe(
      'demo-zone',
    )
    const combo = evaluateZoneType(
      [...three(), listing({ zone: 'Militari' }), listing({ type: 'Casa' })],
      zone,
      'apartamente',
    )!
    expect(combo.realCount).toBe(3)
  })
  it('sale and rent medians are never mixed; each hides below its own floor', () => {
    const combo = evaluateZoneType(
      [
        listing({ price: 100000, areaSqm: 50 }),
        listing({ price: 150000, areaSqm: 50 }),
        listing({ transaction: 'Inchiriere', price: 600 }),
        listing({ transaction: 'Inchiriere', price: 800 }),
        listing({ transaction: 'Inchiriere', price: 1000 }),
      ],
      zone,
      'apartamente',
    )!
    expect(combo.eligible).toBe(true)
    expect(combo.saleCount).toBe(2)
    expect(combo.rentCount).toBe(3)
    expect(combo.medianSalePricePerSqm).toBeNull()
    expect(combo.saleSample).toBe(2)
    expect(combo.medianRent).toBe(800)
    expect(combo.rentSample).toBe(3)
  })
  it('non-EUR / zero-area sale rows stay out of the €/m² sample', () => {
    const combo = evaluateZoneType(
      [...three(), listing({ currency: 'RON' }), listing({ areaSqm: 0 })],
      zone,
      'apartamente',
    )!
    expect(combo.realCount).toBe(5)
    expect(combo.saleSample).toBe(3)
    expect(combo.medianSalePricePerSqm).toBe(3000)
  })
})

describe('qualifying combos, sitemap, metadata, JSON-LD', () => {
  it('only qualifying combos are returned, across zones', () => {
    const rows = [
      ...three(),
      listing({ zone: 'Militari', type: 'Casa' }),
      listing({ zone: 'Militari', type: 'Casa' }),
      listing({ zone: 'Militari', type: 'Casa' }),
      listing({ type: 'Vila' }),
    ]
    const combos = qualifyingZoneTypeCombos(rows, [zone, otherZone])
    expect(combos.map((c) => `${c.zone.slug}/${c.def.segment}`)).toEqual([
      'dorobanti/apartamente',
      'militari/case',
    ])
    expect(qualifyingZoneTypeCombos(rows, [zone], { catalogueIsDemo: true })).toEqual([])
  })
  it('sitemap carries qualifying RO+EN combo URLs with record lastModified, deduped', () => {
    const combo = evaluateZoneType(three(), zone, 'apartamente')!
    const paths = zoneTypeSitemapPaths(combo)
    const entries = buildSitemapEntries([], [zone], 'https://example.test', [], [paths, paths])
    const urls = entries.map((e) => e.url)
    expect(urls).toContain('https://example.test/zone/dorobanti/apartamente')
    expect(urls).toContain('https://example.test/en/zones/dorobanti/apartamente')
    expect(new Set(urls).size).toBe(urls.length)
    expect(
      entries.find((e) => e.url.endsWith('/zone/dorobanti/apartamente'))?.lastModified?.toISOString(),
    ).toBe('2026-03-01T00:00:00.000Z')
    // No combo paths passed (ineligible) -> no combo URLs at all.
    const bare = buildSitemapEntries([], [zone], 'https://example.test')
    expect(bare.some((e) => e.url.includes('apartamente'))).toBe(false)
  })
  it('metadata: canonical + hreflang pair; noindex only when ineligible', () => {
    const eligible = zoneTypeMetadata(evaluateZoneType(three(), zone, 'apartamente')!, 'ro')
    expect(eligible.alternates?.canonical).toBe('/zone/dorobanti/apartamente')
    expect(eligible.alternates?.languages).toMatchObject({
      ro: '/zone/dorobanti/apartamente',
      en: '/en/zones/dorobanti/apartamente',
      'x-default': '/zone/dorobanti/apartamente',
    })
    expect(eligible.robots).toBeUndefined()
    expect(eligible.description).toContain('n=3')

    const thin = zoneTypeMetadata(
      evaluateZoneType(three().slice(0, 1), zone, 'apartamente')!,
      'en',
    )
    expect(thin.alternates?.canonical).toBe('/en/zones/dorobanti/apartamente')
    expect(thin.robots).toMatchObject({ index: false, follow: true })
    expect(thin.description).toContain('n=1')
  })
  it('JSON-LD ItemList only when eligible, real listings, locale paths', () => {
    const combo = evaluateZoneType(three(), zone, 'apartamente')!
    const ld = zoneTypeJsonLd(combo, 'en', 'https://example.test') as {
      mainEntity: { numberOfItems: number; itemListElement: { url: string }[] }
    }
    expect(ld.mainEntity.numberOfItems).toBe(3)
    expect(ld.mainEntity.itemListElement[0]?.url).toContain('/en/properties/')
    const thin = evaluateZoneType(three().slice(0, 2), zone, 'apartamente')!
    expect(zoneTypeJsonLd(thin, 'ro')).toBeNull()
  })
})
