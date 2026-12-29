import { describe, expect, it } from 'vitest'
import type { Property } from '@/lib/types'
import {
  buildCatalogueReply,
  buildChatSystemPrompt,
  buildGroundingContext,
  parseIntent,
  verifyReply,
} from '@/lib/ai-chat-grounding'

function property(overrides: Partial<Property>): Property {
  return {
    id: 'p1',
    title: 'Apartament 2 camere Militari',
    slug: 'apartament-2-camere-militari',
    description: '',
    type: 'Apartament',
    transaction: 'VANZARE',
    price: 95_000,
    currency: 'EUR',
    areaSqm: 50,
    rooms: 2,
    bathrooms: 1,
    floor: 3,
    yearBuilt: 1980,
    address: '',
    zone: 'Militari',
    sector: 'Sector 6',
    city: 'București',
    lat: null,
    lng: null,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  } as Property
}

const catalogue = [
  property({}),
  property({ id: 'p2', slug: 'apt-militari-2', title: 'Apartament Militari Residence', price: 110_000, areaSqm: 55 }),
  property({ id: 'p3', slug: 'apt-militari-3', title: 'Apartament 2 camere Lujerului', price: 100_000, areaSqm: 52 }),
  property({ id: 'p4', slug: 'apt-dristor', title: 'Apartament 3 camere Dristor', zone: 'Dristor', rooms: 3, price: 140_000, areaSqm: 70 }),
  property({ id: 'p5', slug: 'demo-1', title: 'Demo Militari', isDemo: true, price: 50_000 }),
  property({ id: 'p6', slug: 'draft-1', title: 'Draft Militari', status: 'DRAFT', price: 60_000 }),
]

describe('parseIntent', () => {
  it('parses rooms, budget and transaction', () => {
    const intent = parseIntent('Caut apartament cu 2 camere sub 120.000 euro, de vânzare')
    expect(intent.rooms).toBe(2)
    expect(intent.maxPrice).toBe(120_000)
    expect(intent.transaction).toBe('sale')
  })

  it('reads bare small budgets as thousands and rent intent', () => {
    const intent = parseIntent('Vreau să închiriez ceva sub 600 euro')
    expect(intent.transaction).toBe('rent')
    expect(intent.maxPrice).toBe(600)
    expect(parseIntent('buget 150').maxPrice).toBe(150_000)
  })
})

describe('buildGroundingContext', () => {
  it('retrieves only real published listings and excludes demo/draft', () => {
    const context = buildGroundingContext(catalogue, 'Apartament 2 camere în Militari sub 120.000 euro')
    const slugs = context.sources.map((source) => source.slug)
    expect(slugs).toContain('apartament-2-camere-militari')
    expect(slugs).not.toContain('demo-1')
    expect(slugs).not.toContain('draft-1')
    expect(slugs).not.toContain('apt-dristor')
    expect(context.catalogueSize).toBe(4)
    expect(context.demoExcluded).toBe(2)
  })

  it('computes zone median with n= only from real listings', () => {
    const context = buildGroundingContext(catalogue, 'Cât costă în Militari?')
    const stat = context.zoneStats.find((entry) => entry.zone === 'Militari')
    expect(stat?.sampleSize).toBe(3)
    // per-m²: 1900, 2000, ~1923 → median 1923
    expect(stat?.medianPricePerSqm).toBe(1923)
    expect(context.contextText).toContain('n=3')
  })

  it('never cites listings above the stated budget when matches exist', () => {
    const context = buildGroundingContext(catalogue, 'Apartament în Militari sub 96.000 euro')
    expect(context.sources.every((source) => source.price <= 96_000)).toBe(true)
  })

  it('returns no sources for unmatched requests instead of inventing', () => {
    const context = buildGroundingContext(catalogue, 'Casă cu piscină în Pipera?')
    expect(context.sources).toHaveLength(0)
    expect(buildCatalogueReply(context)).toContain('nu inventez')
  })
})

describe('verifyReply', () => {
  const context = buildGroundingContext(catalogue, 'Apartament 2 camere în Militari')

  it('accepts replies citing retrieved slugs and known amounts', () => {
    const reply = 'Am găsit [apartament-2-camere-militari] la 95.000 EUR în Militari.'
    expect(verifyReply(reply, context).ok).toBe(true)
  })

  it('rejects invented slugs and prices', () => {
    const reply = 'Îți recomand [penthouse-inventat] la doar 75.000 EUR.'
    const result = verifyReply(reply, context)
    expect(result.ok).toBe(false)
    expect(result.inventedSlugs).toEqual(['penthouse-inventat'])
    expect(result.inventedAmounts).toEqual([75_000])
  })
})

describe('prompt and catalogue reply', () => {
  it('prompt restricts facts to context and requires slug citations', () => {
    const context = buildGroundingContext(catalogue, 'Militari')
    const prompt = buildChatSystemPrompt(context)
    expect(prompt).toContain('EXCLUSIV datele din context')
    expect(prompt).toContain('[apartament-2-camere-militari]')
  })

  it('catalogue reply lists real listings with slugs', () => {
    const context = buildGroundingContext(catalogue, 'Apartament 2 camere în Militari')
    const reply = buildCatalogueReply(context)
    expect(reply).toContain('[apartament-2-camere-militari]')
    expect(reply).toContain('95.000 EUR')
  })
})
