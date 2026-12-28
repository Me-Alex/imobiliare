import { describe, expect, it } from 'vitest'
import {
  buildCompareContexts,
  buildCompareRows,
  buildCompareUrl,
  DEFAULT_FAVORITE_META,
  deriveTradeoffs,
  diffSavedSearchCheck,
  differencesOnly,
  filterAndSortShortlist,
  matchReasons,
  parseCompareIds,
  parseFavoriteMeta,
  parseFavoriteMetaMap,
  parseSavedSearchChecks,
  priceChangeSinceSaved,
  uniqueBestIndex,
  type CompareContext,
} from './shortlist'
import type { Property } from './types'

function prop(overrides: Partial<Property> = {}): Property {
  return {
    id: 'p1',
    title: 'Apartament test',
    slug: 'apartament-test',
    description: 'Lângă metrou',
    type: 'APARTMENT',
    transaction: 'SALE',
    price: 150000,
    currency: 'EUR',
    areaSqm: 60,
    rooms: 2,
    bathrooms: 1,
    floor: 3,
    yearBuilt: 2000,
    address: 'Str. Test 1',
    zone: 'Militari',
    sector: 'Sector 6',
    city: 'București',
    lat: 44.43,
    lng: 26.02,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: 2500,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

const ctx = (overrides: Partial<CompareContext> = {}): CompareContext => ({
  zoneDeltaPercent: null,
  zoneMedianPricePerSqm: null,
  zoneSample: 0,
  daysOnMarket: 10,
  trustCompleted: 2,
  trustTotal: 8,
  priceLastChangeAt: null,
  previousPrice: null,
  previousCurrency: null,
  priceChangePercent: null,
  ...overrides,
})

describe('favorite meta migration', () => {
  it('defaults for missing/corrupt/legacy shapes', () => {
    expect(parseFavoriteMeta(null)).toEqual(DEFAULT_FAVORITE_META)
    expect(parseFavoriteMeta('x')).toEqual(DEFAULT_FAVORITE_META)
    expect(parseFavoriteMeta({ status: 'bogus', savedPrice: -5, savedAt: 'nope' })).toEqual(
      DEFAULT_FAVORITE_META,
    )
    expect(parseFavoriteMetaMap(['a'])).toEqual({})
    expect(parseFavoriteMetaMap(null)).toEqual({})
  })

  it('keeps valid fields and drops invalid ones', () => {
    const meta = parseFavoriteMeta({
      status: 'de-vizitat',
      note: 'Sună agentul',
      savedPrice: 140000,
      savedCurrency: 'EUR',
      savedAt: '2026-12-20T10:00:00Z',
    })
    expect(meta.status).toBe('de-vizitat')
    expect(meta.note).toBe('Sună agentul')
    expect(meta.savedPrice).toBe(140000)
  })
})

describe('price change since saved', () => {
  it('is null without a snapshot or across currencies', () => {
    expect(priceChangeSinceSaved(DEFAULT_FAVORITE_META, prop())).toBeNull()
    const meta = { ...DEFAULT_FAVORITE_META, savedPrice: 160000, savedCurrency: 'RON' }
    expect(priceChangeSinceSaved(meta, prop())).toBeNull()
  })

  it('computes drop and rise', () => {
    const meta = { ...DEFAULT_FAVORITE_META, savedPrice: 160000, savedCurrency: 'EUR' }
    const change = priceChangeSinceSaved(meta, prop({ price: 152000 }))
    expect(change?.direction).toBe('down')
    expect(change?.delta).toBe(-8000)
    expect(change?.deltaPercent).toBeCloseTo(-5)
  })
})

describe('shortlist filter and sort', () => {
  const a = prop({ id: 'a', price: 100000 })
  const b = prop({ id: 'b', price: 90000 })
  const c = prop({ id: 'c', price: 110000 })
  const metaMap = {
    a: { ...DEFAULT_FAVORITE_META, status: 'de-vizitat' as const, savedPrice: 120000, savedCurrency: 'EUR', savedAt: '2026-12-20T00:00:00Z' },
    b: { ...DEFAULT_FAVORITE_META, status: 'respins' as const },
    c: { ...DEFAULT_FAVORITE_META, status: 'de-vizitat' as const, savedPrice: 100000, savedCurrency: 'EUR', savedAt: '2026-12-25T00:00:00Z' },
  }

  it('filters by status, defaulting unknown meta to favorit', () => {
    expect(filterAndSortShortlist([a, b, c], metaMap, 'de-vizitat', 'recent').map((p) => p.id)).toEqual(['c', 'a'])
    expect(filterAndSortShortlist([a], {}, 'favorit', 'recent')).toHaveLength(1)
  })

  it('sorts by price and by biggest drop (unknown snapshots last)', () => {
    expect(filterAndSortShortlist([a, b, c], metaMap, 'toate', 'price-asc').map((p) => p.id)).toEqual(['b', 'a', 'c'])
    expect(filterAndSortShortlist([a, b, c], metaMap, 'toate', 'price-drop').map((p) => p.id)).toEqual(['a', 'c', 'b'])
  })
})

describe('trade-off sentences', () => {
  it('explains price vs area/rooms/year in plain Romanian', () => {
    const cheap = prop({ id: 'a', title: 'Mic', price: 100000, areaSqm: 45, rooms: 2, yearBuilt: 1975 })
    const big = prop({ id: 'b', title: 'Mare', price: 130000, areaSqm: 65, rooms: 3, yearBuilt: 2015 })
    const sentences = deriveTradeoffs([big, cheap], { a: ctx(), b: ctx() })
    expect(sentences[0]).toContain('mai ieftin cu 30.000 €')
    expect(sentences[0]).toContain('20 m² mai mult')
    expect(sentences[0]).toContain('1 cameră în plus')
    expect(sentences[0]).toContain('bloc mai nou cu 40 ani')
  })

  it('adds zone-median context with sample size, skips it without data', () => {
    const a = prop({ id: 'a', price: 100000 })
    const b = prop({ id: 'b', price: 120000 })
    const withMedian = deriveTradeoffs([a, b], {
      a: ctx({ zoneDeltaPercent: -8.4, zoneMedianPricePerSqm: 2700, zoneSample: 12 }),
      b: ctx(),
    })
    expect(withMedian.some((s) => s.includes('sub mediana zonei') && s.includes('n=12'))).toBe(true)
    const without = deriveTradeoffs([a, b], { a: ctx(), b: ctx() })
    expect(without.some((s) => s.includes('mediana'))).toBe(false)
  })

  it('returns nothing for fewer than two listings', () => {
    expect(deriveTradeoffs([prop()], {})).toEqual([])
    expect(deriveTradeoffs([], {})).toEqual([])
  })
})

describe('compare rows', () => {
  it('highlights only a unique best; ties highlight nothing', () => {
    expect(uniqueBestIndex([1, 2], 'low')).toBe(0)
    expect(uniqueBestIndex([1, 1], 'low')).toBeUndefined()
    expect(uniqueBestIndex([null, 2], 'low')).toBeUndefined()
  })

  it('labels demo in zone/trust rows and filters identical rows', () => {
    const demo = prop({ id: 'd', isDemo: true, price: 100000 })
    const real = prop({ id: 'r', price: 100000 })
    const rows = buildCompareRows([demo, real], { d: ctx(), r: ctx() })
    expect(rows.find((r) => r.key === 'zoneDelta')?.values[0]).toContain('Demo')
    expect(rows.find((r) => r.key === 'trust')?.values[0]).toBe('Demo')
    const diffs = differencesOnly(rows)
    expect(diffs.some((r) => r.key === 'price')).toBe(false)
    expect(diffs.some((r) => r.key === 'trust')).toBe(true)
  })

  it('builds contexts from catalogue, excluding demo from the median', () => {
    const catalogue = [
      prop({ id: 'a', price: 120000, areaSqm: 60 }),
      prop({ id: 'b', price: 150000, areaSqm: 60 }),
      prop({ id: 'c', price: 180000, areaSqm: 60 }),
      prop({ id: 'demo', price: 60000, areaSqm: 60, isDemo: true }),
    ]
    const contexts = buildCompareContexts(catalogue.slice(0, 1), catalogue, new Date('2026-12-28T00:00:00Z'))
    expect(contexts.a?.zoneSample).toBe(3)
    expect(contexts.a?.zoneMedianPricePerSqm).toBe(2500)
    expect(contexts.a?.zoneDeltaPercent).toBeCloseTo(-20)
    expect(contexts.a?.daysOnMarket).toBe(26)
  })

  it('carries the recorded price-change summary from the catalogue entry', () => {
    const compared = [prop({ id: 'a', price: 115000 })]
    const catalogue = [
      prop({
        id: 'a',
        price: 115000,
        priceLastChangeAt: '2026-12-20T10:00:00Z',
        previousPrice: 120000,
        previousCurrency: 'EUR',
        priceChangePercent: -4.17,
      }),
      prop({ id: 'b', price: 150000 }),
    ]
    const contexts = buildCompareContexts(compared, catalogue, new Date('2026-12-28T00:00:00Z'))
    expect(contexts.a?.previousPrice).toBe(120000)
    expect(contexts.a?.priceChangePercent).toBeCloseTo(-4.17)
    const rows = buildCompareRows(
      [compared[0]!, catalogue[1]!],
      { a: contexts.a!, b: ctx() },
    )
    const row = rows.find((r) => r.key === 'priceChange')
    expect(row?.values[0]).toContain('120.000')
    expect(row?.values[0]).toContain('115.000')
    expect(row?.values[1]).toBe('—')
  })
})

describe('compare URL', () => {
  it('round-trips ids, dedupes and caps at three', () => {
    expect(buildCompareUrl(['a', 'b', 'a', 'c', 'd'])).toBe('/compara?ids=a,b,c')
    expect(parseCompareIds('?ids=a,b,a,c,d')).toEqual(['a', 'b', 'c'])
    expect(parseCompareIds('')).toEqual([])
    expect(buildCompareUrl([])).toBe('/compara')
  })
})

describe('saved-search match reasons', () => {
  const filters = {
    transaction: 'SALE',
    selectedType: 'APARTMENT',
    selectedZone: 'Militari',
    rooms: 2,
    priceRange: [0, 160000] as [number, number | null],
    priceRangeVersion: 2 as const,
    searchQuery: 'metrou',
  }

  it('matches with reasons, diacritic-insensitive keyword', () => {
    const result = matchReasons(prop(), filters)
    expect(result.matches).toBe(true)
    expect(result.reasons).toContain('În zona Militari')
    expect(result.reasons.some((r) => r.includes('bugetul'))).toBe(true)
  })

  it('reports failed criteria and alias values', () => {
    const result = matchReasons(
      prop({ type: 'Casa', transaction: 'Inchiriere', zone: 'Titan', rooms: 1, price: 200000, description: '' }),
      filters,
    )
    expect(result.matches).toBe(false)
    expect(result.failed.length).toBeGreaterThanOrEqual(5)
    // Romanian alias values still match canonical filter values.
    expect(matchReasons(prop({ type: 'Apartament', transaction: 'Vanzare' }), filters).matches).toBe(true)
  })
})

describe('saved-search check snapshot', () => {
  it('parses migration-safely', () => {
    expect(parseSavedSearchChecks(null)).toEqual({})
    expect(parseSavedSearchChecks({ s1: { lastCheckedAt: 'bad' } })).toEqual({})
    const parsed = parseSavedSearchChecks({
      s1: { lastCheckedAt: '2026-12-20T00:00:00Z', seenIds: ['a', 3], prices: { a: 100, b: -1 } },
    })
    expect(parsed.s1?.seenIds).toEqual(['a'])
    expect(parsed.s1?.prices).toEqual({ a: 100 })
  })

  it('diffs new matches, price drops and removals; first check is explicit', () => {
    const matches = [prop({ id: 'a', price: 90000 }), prop({ id: 'b', price: 100000 })]
    expect(diffSavedSearchCheck(undefined, matches).isFirstCheck).toBe(true)
    const diff = diffSavedSearchCheck(
      { lastCheckedAt: '2026-12-20T00:00:00Z', seenIds: ['a', 'gone'], prices: { a: 100000 } },
      matches,
    )
    expect(diff.newMatches.map((p) => p.id)).toEqual(['b'])
    expect(diff.priceDrops).toEqual([{ property: matches[0], from: 100000, to: 90000 }])
    expect(diff.removedCount).toBe(1)
  })
})
