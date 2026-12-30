import { describe, expect, it } from 'vitest'
import {
  buildLeaderboard,
  formatMetricValue,
  isLeaderboardMissingError,
  LEADERBOARD_METRICS,
  MIN_AGENTS_FOR_RANKING,
  MIN_COMPLETED_VIEWINGS_FOR_RANKING,
  MIN_LISTINGS_FOR_RANKING,
  MIN_REVIEWS_FOR_RANKING,
  normalizeLeaderboardAgents,
  rankByMetric,
  type LeaderboardAgent,
  type LeaderboardMetric,
} from './agent-leaderboard'
import { MIN_RESPONSE_SAMPLE } from './public-agents'

function agent(partial: Partial<LeaderboardAgent>): LeaderboardAgent {
  return {
    id: '11111111-2222-3333-4444-555555555555',
    slug: 'ana-popescu-111111',
    name: 'Ana Popescu',
    role: 'AGENT',
    companyName: null,
    publishedListings: 0,
    reviewCount: 0,
    reviewAverage: null,
    responseMedianMinutes: null,
    responseSample: null,
    completedViewings: 0,
    ...partial,
  }
}

function metric(id: LeaderboardMetric['id']): LeaderboardMetric {
  const found = LEADERBOARD_METRICS.find((m) => m.id === id)
  if (!found) throw new Error(`missing metric ${id}`)
  return found
}

describe('normalizeLeaderboardAgents', () => {
  it('keeps only public fields and drops email/phone if present', () => {
    const agents = normalizeLeaderboardAgents([
      {
        id: 'a1',
        slug: 'ana-popescu-111111',
        name: 'Ana Popescu',
        role: 'AGENT',
        company_name: 'HQS',
        published_listings: 4,
        review_count: 6,
        review_average: '4.8',
        response_median_minutes: 42,
        response_sample: 9,
        completed_viewings: 12,
        email: 'ana@example.ro',
        phone: '0700000000',
      },
    ])
    expect(agents).toHaveLength(1)
    expect(agents[0]).not.toHaveProperty('email')
    expect(agents[0]).not.toHaveProperty('phone')
    expect(agents[0]?.reviewAverage).toBe(4.8)
    expect(agents[0]?.responseSample).toBe(9)
  })

  it('hides the review average below the ranking floor even if supplied', () => {
    const agents = normalizeLeaderboardAgents([
      {
        id: 'a1',
        slug: 'ana-popescu-111111',
        name: 'Ana Popescu',
        role: 'AGENT',
        review_count: MIN_REVIEWS_FOR_RANKING - 1,
        review_average: 5,
      },
    ])
    expect(agents[0]?.reviewCount).toBe(MIN_REVIEWS_FOR_RANKING - 1)
    expect(agents[0]?.reviewAverage).toBeNull()
  })

  it('hides response median and sample below the privacy floor', () => {
    const agents = normalizeLeaderboardAgents([
      {
        id: 'a1',
        slug: 'ana-popescu-111111',
        name: 'Ana Popescu',
        role: 'AGENT',
        response_median_minutes: 5,
        response_sample: MIN_RESPONSE_SAMPLE - 1,
      },
    ])
    expect(agents[0]?.responseMedianMinutes).toBeNull()
    expect(agents[0]?.responseSample).toBeNull()
  })

  it('drops rows without a valid public slug, name or staff role, and dedupes', () => {
    const row = {
      id: 'a1',
      slug: 'ana-popescu-111111',
      name: 'Ana Popescu',
      role: 'AGENT',
    }
    const agents = normalizeLeaderboardAgents([
      row,
      row,
      { ...row, id: 'a2', slug: 'Bad Slug!' },
      { ...row, id: 'a3', slug: 'client-x', role: 'CLIENT' },
      { ...row, id: 'a4', slug: 'fara-nume', name: '  ' },
      'not-a-row',
      null,
    ])
    expect(agents.map((a) => a.slug)).toEqual(['ana-popescu-111111'])
  })

  it('clamps negative and non-numeric counts to zero', () => {
    const agents = normalizeLeaderboardAgents([
      {
        id: 'a1',
        slug: 'ana-popescu-111111',
        name: 'Ana Popescu',
        role: 'ADMIN',
        published_listings: -3,
        review_count: 'multe',
        completed_viewings: 7.9,
      },
    ])
    expect(agents[0]?.publishedListings).toBe(0)
    expect(agents[0]?.reviewCount).toBe(0)
    expect(agents[0]?.completedViewings).toBe(7)
  })
})

describe('rankByMetric', () => {
  it('ranks review averages only at/above the floor; below stays unranked with n=', () => {
    const ranking = rankByMetric(
      [
        agent({ slug: 'a-unu', name: 'A Unu', reviewCount: 8, reviewAverage: 4.9 }),
        agent({ slug: 'b-doi', name: 'B Doi', reviewCount: 5, reviewAverage: 4.6 }),
        agent({ slug: 'c-trei', name: 'C Trei', reviewCount: 4, reviewAverage: null }),
      ],
      metric('reviews'),
    )
    expect(ranking.isRanking).toBe(true)
    expect(ranking.ranked.map((r) => [r.rank, r.agent.slug, r.sample])).toEqual([
      [1, 'a-unu', 8],
      [2, 'b-doi', 5],
    ])
    expect(ranking.unranked).toHaveLength(1)
    expect(ranking.unranked[0]?.knownSample).toBe(4)
    expect(ranking.unranked[0]?.reasonLabel).toContain('n=4')
    expect(ranking.unranked[0]?.reasonLabel).toContain(
      `pragul este ${MIN_REVIEWS_FOR_RANKING}`,
    )
  })

  it('never ranks a single eligible agent', () => {
    const ranking = rankByMetric(
      [
        agent({ slug: 'a-unu', name: 'A Unu', reviewCount: 20, reviewAverage: 5 }),
        agent({ slug: 'b-doi', name: 'B Doi', reviewCount: 1, reviewAverage: null }),
      ],
      metric('reviews'),
    )
    expect(ranking.isRanking).toBe(false)
    expect(ranking.ranked).toEqual([])
    expect(ranking.unranked.map((u) => u.agent.slug)).toEqual(['a-unu', 'b-doi'])
    expect(ranking.unranked[0]?.reasonLabel).toContain(
      `cel puțin ${MIN_AGENTS_FOR_RANKING} agenți`,
    )
  })

  it('shares ranks on ties (competition ranking) with alphabetical display order', () => {
    const ranking = rankByMetric(
      [
        agent({ slug: 'z-zaharia', name: 'Zaharia', completedViewings: 10 }),
        agent({ slug: 'a-ana', name: 'Ana', completedViewings: 10 }),
        agent({ slug: 'm-mihai', name: 'Mihai', completedViewings: 12 }),
        agent({ slug: 'b-bogdan', name: 'Bogdan', completedViewings: 6 }),
      ],
      metric('completedViewings'),
    )
    expect(ranking.ranked.map((r) => [r.rank, r.agent.name])).toEqual([
      [1, 'Mihai'],
      [2, 'Ana'],
      [2, 'Zaharia'],
      [4, 'Bogdan'],
    ])
  })

  it('ranks response time ascending and hides the sample below the floor', () => {
    const ranking = rankByMetric(
      [
        agent({
          slug: 'a-unu',
          name: 'A Unu',
          responseMedianMinutes: 120,
          responseSample: 6,
        }),
        agent({
          slug: 'b-doi',
          name: 'B Doi',
          responseMedianMinutes: 30,
          responseSample: 5,
        }),
        agent({ slug: 'c-trei', name: 'C Trei' }),
      ],
      metric('response'),
    )
    expect(ranking.ranked.map((r) => r.agent.slug)).toEqual(['b-doi', 'a-unu'])
    expect(ranking.ranked[0]?.valueLabel).toBe('30 min')
    expect(ranking.ranked[1]?.valueLabel).toBe('2 h')
    expect(ranking.unranked[0]?.knownSample).toBeNull()
    expect(ranking.unranked[0]?.reasonLabel).not.toContain('n=')
    expect(ranking.unranked[0]?.reasonLabel).toContain(
      `sub pragul de ${MIN_RESPONSE_SAMPLE}`,
    )
  })

  it('applies the listings floor and states the known count below it', () => {
    const ranking = rankByMetric(
      [
        agent({ slug: 'a-unu', name: 'A Unu', publishedListings: 9 }),
        agent({ slug: 'b-doi', name: 'B Doi', publishedListings: 3 }),
        agent({
          slug: 'c-trei',
          name: 'C Trei',
          publishedListings: MIN_LISTINGS_FOR_RANKING - 1,
        }),
      ],
      metric('publishedListings'),
    )
    expect(ranking.ranked.map((r) => r.agent.slug)).toEqual(['a-unu', 'b-doi'])
    expect(ranking.unranked[0]?.knownSample).toBe(MIN_LISTINGS_FOR_RANKING - 1)
  })

  it('applies the completed-viewings floor', () => {
    const ranking = rankByMetric(
      [
        agent({
          slug: 'a-unu',
          name: 'A Unu',
          completedViewings: MIN_COMPLETED_VIEWINGS_FOR_RANKING - 1,
        }),
        agent({ slug: 'b-doi', name: 'B Doi', completedViewings: 8 }),
      ],
      metric('completedViewings'),
    )
    // Only one agent over the floor: no ranking is shown at all.
    expect(ranking.isRanking).toBe(false)
    expect(ranking.ranked).toEqual([])
    expect(ranking.unranked).toHaveLength(2)
  })

  it('produces no ranking from an empty or single-agent opt-in set', () => {
    for (const ranking of buildLeaderboard([])) {
      expect(ranking.isRanking).toBe(false)
      expect(ranking.ranked).toEqual([])
      expect(ranking.unranked).toEqual([])
    }
    const single = buildLeaderboard([
      agent({
        reviewCount: 50,
        reviewAverage: 5,
        responseMedianMinutes: 10,
        responseSample: 50,
        completedViewings: 50,
        publishedListings: 50,
      }),
    ])
    for (const ranking of single) {
      expect(ranking.isRanking).toBe(false)
      expect(ranking.ranked).toEqual([])
    }
  })

  it('defines separate metrics with disclosed methodology and no composite', () => {
    expect(LEADERBOARD_METRICS.map((m) => m.id)).toEqual([
      'reviews',
      'response',
      'completedViewings',
      'publishedListings',
    ])
    for (const m of LEADERBOARD_METRICS) {
      expect(m.methodology.length).toBeGreaterThan(40)
      expect(m.floor).toBeGreaterThan(0)
    }
  })
})

describe('formatMetricValue', () => {
  it('formats with Romanian decimal comma and honest units', () => {
    expect(formatMetricValue('reviews', 4.8)).toBe('4,8 din 5')
    expect(formatMetricValue('response', 45)).toBe('45 min')
    expect(formatMetricValue('response', 95)).toBe('1 h 35 min')
    expect(formatMetricValue('completedViewings', 12)).toBe('12')
  })
})

describe('isLeaderboardMissingError', () => {
  it('recognizes a missing RPC and rejects other errors', () => {
    expect(isLeaderboardMissingError({ code: 'PGRST202', message: 'x' })).toBe(true)
    expect(
      isLeaderboardMissingError({
        code: '42883',
        message: 'function public_agent_leaderboard() does not exist',
      }),
    ).toBe(true)
    expect(isLeaderboardMissingError({ code: '42501', message: 'denied' })).toBe(false)
    expect(isLeaderboardMissingError(null)).toBe(false)
  })
})
