import { describe, expect, it } from 'vitest'
import {
  buildShareLinks,
  canonicalUrl,
  homeShareCard,
  homeShareMetadata,
  propertyShareCard,
  propertyShareMetadata,
  zoneShareCard,
  zoneShareMetadata,
} from './share-cards'
import type { Property, Zone } from './types'
import type { ZoneEvidence } from './zone-evidence'

const property = {
  slug: 'apt-1', title: 'Apartament luminos', price: 120000, currency: 'EUR',
  areaSqm: 60, rooms: 3, floor: 4, zone: 'Militari', type: 'APARTMENT',
  transaction: 'SALE',
} as Property
const zone = {
  slug: 'militari', name: 'Militari', sector: 'Sector 6', description: null,
  avgPriceSqm: 9999,
} as Zone
const evidence = {
  realListings: 9, saleSample: 7, medianPricePerSqm: 2000,
} as ZoneEvidence

describe('share cards', () => {
  it('home card makes no numeric claim', () => {
    const card = homeShareCard()
    expect(card.figure).toBeNull()
    expect(card.badge).toBeNull()
  })

  it('property card carries real price, derived €/m² and facts', () => {
    const card = propertyShareCard(property)
    expect(card.figure).toContain('120')
    expect(card.facts).toContain('3 camere')
    expect(card.facts).toContain('60 m²')
    expect(card.facts.some((f) => f.includes('2.000 €/m²'))).toBe(true)
    expect(card.badge).toBeNull()
  })

  it('demo property is labelled on the card and noindex in metadata', () => {
    const demo = { ...property, isDemo: true }
    expect(propertyShareCard(demo).badge).toContain('DEMO')
    expect(propertyShareMetadata(demo).robots).toMatchObject({ index: false })
    expect(propertyShareMetadata(property).robots).toBeUndefined()
  })

  it('zone card uses computed median with n=, never orientative avgPriceSqm', () => {
    const card = zoneShareCard(zone, evidence, false)
    expect(card.figure).toContain('2.000 €/m²')
    expect(card.facts.some((f) => f.includes('n=7'))).toBe(true)
    expect(JSON.stringify(card)).not.toContain('9.999')
    expect(JSON.stringify(card)).not.toContain('9999')
  })

  it('zone card hides median below sample floor and says so', () => {
    const thin = { ...evidence, saleSample: 2, medianPricePerSqm: null } as ZoneEvidence
    const card = zoneShareCard(zone, thin, false)
    expect(card.figure).toBeNull()
    expect(card.facts[0]).toContain('n=2')
  })

  it('demo zone labelled + noindex', () => {
    expect(zoneShareCard(zone, evidence, true).badge).toContain('DEMO')
    expect(zoneShareMetadata(zone, true).robots).toMatchObject({ index: false })
    expect(zoneShareMetadata(zone, false).robots).toBeUndefined()
  })

  it('metadata points at generated cards with large twitter card', () => {
    const meta = propertyShareMetadata(property)
    const og = meta.openGraph as { images: { url: string; width: number }[] }
    expect(og.images[0]?.url).toBe('/proprietati/apt-1/opengraph-image')
    expect(og.images[0]?.width).toBe(1200)
    expect(meta.twitter).toMatchObject({
      card: 'summary_large_image',
      images: ['/proprietati/apt-1/twitter-image'],
    })
    expect(homeShareMetadata().twitter).toMatchObject({ card: 'summary_large_image' })
    const zoneMeta = zoneShareMetadata(zone, false)
    expect((zoneMeta.openGraph as { images: { url: string }[] }).images[0]?.url)
      .toBe('/zone/militari/opengraph-image')
  })

  it('share links use canonical origin and encode text', () => {
    const links = buildShareLinks('Titlu & co', 'Vezi anunțul', '/proprietati/apt-1', 'https://example.test')
    expect(links.url).toBe('https://example.test/proprietati/apt-1')
    expect(links.whatsapp).toContain(encodeURIComponent('https://example.test/proprietati/apt-1'))
    expect(links.email).toContain(encodeURIComponent('Titlu & co'))
    expect(canonicalUrl('zone/militari', 'https://example.test')).toBe('https://example.test/zone/militari')
  })
})
