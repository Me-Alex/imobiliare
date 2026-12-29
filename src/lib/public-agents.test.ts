import { describe, expect, it } from 'vitest'
import {
  agentListings,
  computeAgentStats,
  isPublicAgentsMissingError,
  isValidAgentSlug,
  normalizePublicAgents,
  proposeAgentSlug,
  responseTimeLabel,
} from './public-agents'
import type { Property } from './types'

const AGENT_ID = '11111111-2222-3333-4444-555555555555'

function listing(partial: Partial<Property>): Property {
  return {
    id: 'p1',
    title: 'Apartament',
    slug: 'apartament',
    description: '',
    type: 'APARTMENT',
    transaction: 'SALE',
    price: 100000,
    currency: 'EUR',
    areaSqm: 50,
    rooms: 2,
    bathrooms: 1,
    floor: 1,
    yearBuilt: 2000,
    address: 'Str. Exemplu',
    zone: 'Floreasca',
    sector: null,
    city: 'București',
    lat: null,
    lng: null,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: 2000,
    agentId: AGENT_ID,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...partial,
  }
}

describe('normalizePublicAgents', () => {
  it('keeps only public fields and drops email/phone if present', () => {
    const agents = normalizePublicAgents([
      {
        id: AGENT_ID,
        slug: 'ana-popescu-111111',
        name: 'Ana Popescu',
        role: 'AGENT',
        avatar_url: 'https://example.com/a.jpg',
        bio: '  Agent în Floreasca. ',
        company_name: 'HQS',
        license_number: null,
        email: 'ana@example.com',
        phone: '0700000000',
        response_median_minutes: 42,
        response_sample: 9,
      },
    ])
    expect(agents).toHaveLength(1)
    expect(agents[0]?.bio).toBe('Agent în Floreasca.')
    expect(JSON.stringify(agents[0])).not.toContain('ana@example.com')
    expect(JSON.stringify(agents[0])).not.toContain('0700000000')
    expect(agents[0]?.responseMedianMinutes).toBe(42)
  })

  it('rejects non-staff roles, bad slugs and nameless rows', () => {
    expect(
      normalizePublicAgents([
        { id: '1', slug: 'client-x', name: 'Client', role: 'CLIENT' },
        { id: '2', slug: 'Bad Slug!', name: 'Agent', role: 'AGENT' },
        { id: '3', slug: 'agent-x', name: ' ', role: 'AGENT' },
        null,
        'nope',
      ]),
    ).toEqual([])
  })

  it('hides response stats below the privacy sample floor', () => {
    const [agent] = normalizePublicAgents([
      {
        id: AGENT_ID,
        slug: 'ana-popescu-111111',
        name: 'Ana Popescu',
        role: 'ADMIN',
        response_median_minutes: 10,
        response_sample: 4,
      },
    ])
    expect(agent?.responseMedianMinutes).toBeNull()
    expect(agent?.responseSample).toBeNull()
    expect(agent && responseTimeLabel(agent)).toBeNull()
  })
})

describe('proposeAgentSlug', () => {
  it('strips diacritics and adds an id suffix', () => {
    expect(proposeAgentSlug('Ștefan Țăranu', AGENT_ID)).toBe('stefan-taranu-111111')
    expect(isValidAgentSlug(proposeAgentSlug('Ștefan Țăranu', AGENT_ID))).toBe(true)
  })
})

describe('computeAgentStats', () => {
  it('excludes demo, unpublished and other agents; medians need n>=3', () => {
    const properties = [
      listing({ id: 'a', price: 90000 }),
      listing({ id: 'b', price: 100000, zone: 'Dorobanți' }),
      listing({ id: 'c', price: 110000 }),
      listing({ id: 'demo', isDemo: true, price: 1 }),
      listing({ id: 'draft', status: 'DRAFT', price: 1 }),
      listing({ id: 'other', agentId: 'someone-else', price: 1 }),
      listing({ id: 'rent', transaction: 'RENT', price: 700 }),
    ]
    const stats = computeAgentStats(properties, AGENT_ID)
    expect(stats.listingCount).toBe(4)
    expect(stats.medianSalePrice).toBe(100000)
    expect(stats.medianPricePerSqm).toBe(2000)
    expect(stats.medianRent).toBeNull()
    expect(stats.rentSample).toBe(1)
    expect(stats.zones[0]).toEqual({ label: 'Floreasca', count: 3 })
    expect(agentListings(properties, AGENT_ID)).toHaveLength(4)
  })

  it('shows no median for a two-listing agent', () => {
    const stats = computeAgentStats(
      [listing({ id: 'a' }), listing({ id: 'b', price: 200000 })],
      AGENT_ID,
    )
    expect(stats.medianSalePrice).toBeNull()
    expect(stats.saleSample).toBe(2)
  })
})

describe('isPublicAgentsMissingError', () => {
  it('recognizes the pre-migration RPC absence', () => {
    expect(isPublicAgentsMissingError({ code: 'PGRST202', message: 'x' })).toBe(true)
    expect(
      isPublicAgentsMissingError({ message: 'function public_agent_profiles() does not exist' }),
    ).toBe(true)
    expect(isPublicAgentsMissingError({ code: '42501', message: 'denied' })).toBe(false)
  })
})
