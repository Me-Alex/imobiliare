import { describe, expect, it } from 'vitest'
import { DEFAULT_FAVORITE_META, type FavoriteMeta } from '@/lib/shortlist'
import {
  isShortlistSchemaMissingError,
  mergeFavoriteMeta,
  mergeSavedSearches,
  metaFromRow,
  planSavedSearchMatches,
  sanitizeCheckSnapshot,
  sanitizeSavedSearchFilters,
  savedSearchFromRow,
  savedSearchIdentity,
  savedSearchNotificationCopy,
  type FavoriteMetaRow,
  type SavedSearchListing,
  type SavedSearchPriceEvent,
} from '@/lib/shortlist-sync'
import type { SavedSearch } from '@/lib/types'

const meta = (patch: Partial<FavoriteMeta>): FavoriteMeta => ({ ...DEFAULT_FAVORITE_META, ...patch })
const row = (patch: Partial<FavoriteMetaRow>): FavoriteMetaRow => ({
  property_id: 'p1',
  shortlist_status: null,
  shortlist_note: null,
  saved_price: null,
  saved_currency: null,
  saved_at: null,
  meta_updated_at: null,
  ...patch,
})

describe('isShortlistSchemaMissingError', () => {
  it('recognizes missing table/column codes', () => {
    expect(isShortlistSchemaMissingError({ code: '42P01' })).toBe(true)
    expect(isShortlistSchemaMissingError({ code: 'PGRST205', message: 'x' })).toBe(true)
    expect(isShortlistSchemaMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isShortlistSchemaMissingError(null)).toBe(false)
  })
})

describe('mergeFavoriteMeta', () => {
  it('uploads local meta when server meta was never written', () => {
    const local = { p1: meta({ status: 'vizitat', note: 'bun', updatedAt: '2026-12-01T00:00:00Z' }) }
    const result = mergeFavoriteMeta([row({})], local)
    expect(result.uploadIds).toEqual(['p1'])
    expect(result.merged.p1?.note).toBe('bun')
  })

  it('newer local wins, newer server wins', () => {
    const server = row({
      shortlist_status: 'respins',
      shortlist_note: 'server',
      meta_updated_at: '2026-12-10T00:00:00Z',
    })
    const olderLocal = { p1: meta({ note: 'local', updatedAt: '2026-12-01T00:00:00Z' }) }
    expect(mergeFavoriteMeta([server], olderLocal).merged.p1?.note).toBe('server')
    expect(mergeFavoriteMeta([server], olderLocal).uploadIds).toEqual([])

    const newerLocal = { p1: meta({ note: 'local', updatedAt: '2026-12-20T00:00:00Z' }) }
    expect(mergeFavoriteMeta([server], newerLocal).merged.p1?.note).toBe('local')
    expect(mergeFavoriteMeta([server], newerLocal).uploadIds).toEqual(['p1'])
  })

  it('never uploads meta for non-server favorites and ignores default local meta', () => {
    const local = { other: meta({ note: 'x', updatedAt: '2026-12-20T00:00:00Z' }), p1: meta({}) }
    const result = mergeFavoriteMeta([row({ shortlist_note: 's', meta_updated_at: '2026-12-01T00:00:00Z' })], local)
    expect(result.uploadIds).toEqual([])
    expect(result.merged.other).toBeUndefined()
    expect(result.merged.p1?.note).toBe('s')
  })

  it('metaFromRow parses numeric strings and defaults', () => {
    const parsed = metaFromRow(row({ saved_price: '120000', saved_currency: 'EUR' }))
    expect(parsed.savedPrice).toBe(120000)
    expect(parsed.status).toBe('favorit')
  })
})

const search = (patch: Partial<SavedSearch>): SavedSearch => ({
  id: 'local-1',
  name: 'Dorobanți 3 camere',
  filters: { selectedZone: 'Dorobanți', rooms: 3 },
  createdAt: '2026-12-01T00:00:00Z',
  ...patch,
})

describe('saved search sanitize + identity', () => {
  it('strips unknown keys and rejects invalid shapes', () => {
    expect(sanitizeSavedSearchFilters({ rooms: 3, evil: 'x' })).toEqual({ rooms: 3 })
    expect(sanitizeSavedSearchFilters({ rooms: '3' })).toBeNull()
    expect(sanitizeSavedSearchFilters({ priceRange: [200, 100] })).toBeNull()
    expect(sanitizeSavedSearchFilters('nope')).toBeNull()
  })

  it('identity is name/diacritic and key-order insensitive', () => {
    const a = search({})
    const b = search({ name: 'dorobanti 3 camere', filters: { rooms: 3, selectedZone: 'Dorobanți' } })
    expect(savedSearchIdentity(a)).toBe(savedSearchIdentity(b))
  })

  it('savedSearchFromRow validates filters', () => {
    const base = {
      id: 'srv-1', user_id: 'u1', name: 'X', last_checked_at: null,
      check_snapshot: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
    }
    expect(savedSearchFromRow({ ...base, filters: { rooms: 2 } })?.id).toBe('srv-1')
    expect(savedSearchFromRow({ ...base, filters: { rooms: 'x' } })).toBeNull()
  })

  it('sanitizeCheckSnapshot bounds and validates', () => {
    expect(sanitizeCheckSnapshot({ lastCheckedAt: 'bad', seenIds: [], prices: {} })).toBeNull()
    const ok = sanitizeCheckSnapshot({
      lastCheckedAt: '2026-12-01T00:00:00Z',
      seenIds: ['a', 5],
      prices: { a: 100, b: -1 },
    })
    expect(ok).toEqual({ lastCheckedAt: '2026-12-01T00:00:00Z', seenIds: ['a'], prices: { a: 100 } })
  })
})

describe('mergeSavedSearches', () => {
  it('dedupes by identity and uploads local-only once', () => {
    const server = [search({ id: 'srv-1' })]
    const local = [search({}), search({ id: 'local-2', name: 'Militari', filters: { selectedZone: 'Militari' } })]
    const result = mergeSavedSearches(server, local)
    expect(result.upload.map((s) => s.id)).toEqual(['local-2'])
    expect(result.idMap).toEqual({ 'local-1': 'srv-1' })
    expect(result.merged).toHaveLength(2)
  })
})

const listing = (patch: Partial<SavedSearchListing>): SavedSearchListing => ({
  id: 'p1', slug: 'apt-1', title: 'Apartament', description: '', address: '',
  zone: 'Dorobanți', type: 'APARTMENT', transaction: 'SALE', price: 150000,
  currency: 'EUR', areaSqm: 70, rooms: 3, featured: false,
  hasVirtualTour: false, status: 'PUBLISHED', ...patch,
})
const event = (patch: Partial<SavedSearchPriceEvent>): SavedSearchPriceEvent => ({
  id: 'e1', propertyId: 'p1', oldPrice: null, newPrice: 150000, currency: 'EUR',
  changedAt: '2026-12-20T00:00:00Z', source: 'initial', ...patch,
})
const runnerSearch = {
  id: 'srv-1', userId: 'u1', email: 'a@example.com', name: 'Dorobanți 3 camere',
  filters: { selectedZone: 'Dorobanți', rooms: 3 },
  createdAt: '2026-12-01T00:00:00Z',
}

describe('planSavedSearchMatches', () => {
  it('new listing matching criteria notifies once, deduped', () => {
    const input = {
      searches: [runnerSearch],
      listingsById: new Map([['p1', listing({})]]),
      events: [event({})],
      existingDedupeKeys: new Set<string>(),
    }
    const plan = planSavedSearchMatches(input)
    expect(plan.matches).toHaveLength(1)
    expect(plan.matches[0]?.kind).toBe('saved_search_new')
    expect(plan.matches[0]?.dedupeKey).toBe('ss:srv-1:e1')

    const again = planSavedSearchMatches({ ...input, existingDedupeKeys: new Set(['ss:srv-1:e1']) })
    expect(again.matches).toHaveLength(0)
    expect(again.alreadyNotified).toBe(1)
  })

  it('price drop notifies; increase, pre-creation, non-EUR, demo do not', () => {
    const base = {
      searches: [runnerSearch],
      listingsById: new Map([['p1', listing({ price: 140000 })]]),
      existingDedupeKeys: new Set<string>(),
    }
    const drop = planSavedSearchMatches({
      ...base,
      events: [event({ source: 'update', oldPrice: 150000, newPrice: 140000 })],
    })
    expect(drop.matches[0]?.kind).toBe('saved_search_price_drop')

    for (const events of [
      [event({ source: 'update', oldPrice: 130000, newPrice: 140000 })],
      [event({ changedAt: '2026-11-01T00:00:00Z' })],
      [event({ currency: 'RON' })],
      [event({ source: 'update', oldPrice: 150000, newPrice: 140000, oldCurrency: 'RON' })],
    ]) {
      expect(planSavedSearchMatches({ ...base, events }).matches).toHaveLength(0)
    }
    expect(
      planSavedSearchMatches({
        ...base,
        listingsById: new Map([['p1', listing({ isDemo: true })]]),
        events: [event({})],
      }).matches,
    ).toHaveLength(0)
  })

  it('non-matching criteria do not notify', () => {
    const plan = planSavedSearchMatches({
      searches: [{ ...runnerSearch, filters: { selectedZone: 'Militari' } }],
      listingsById: new Map([['p1', listing({})]]),
      events: [event({})],
      existingDedupeKeys: new Set<string>(),
    })
    expect(plan.matches).toHaveLength(0)
  })
})

describe('alert preference in sync + runner (Phase 23)', () => {
  const rowBase = {
    id: 'srv-1', user_id: 'u1', name: 'X', filters: { rooms: 2 },
    last_checked_at: null, check_snapshot: null,
    created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
  }

  it('row preference maps visit-only, defaults legacy/garbage to runner', () => {
    expect(savedSearchFromRow({ ...rowBase, alert_preference: 'visit-only' })?.alertPreference).toBe('visit-only')
    expect(savedSearchFromRow(rowBase)?.alertPreference).toBe('runner')
    expect(savedSearchFromRow({ ...rowBase, alert_preference: null })?.alertPreference).toBe('runner')
    expect(savedSearchFromRow({ ...rowBase, alert_preference: 'weekly' })?.alertPreference).toBe('runner')
  })

  it('identity ignores the preference, so changing it cannot duplicate on sync', () => {
    const server = [{ ...search({ id: 'srv-1' }), alertPreference: 'runner' as const }]
    const local = [{ ...search({}), alertPreference: 'visit-only' as const }]
    const result = mergeSavedSearches(server, local)
    expect(result.upload).toHaveLength(0)
    expect(result.merged).toHaveLength(1)
  })

  it('missing alert_preference column is a schema-grace error', () => {
    expect(isShortlistSchemaMissingError({
      code: '42703',
      message: 'column saved_searches.alert_preference does not exist',
    })).toBe(true)
    expect(isShortlistSchemaMissingError({
      code: 'PGRST204',
      message: "Could not find the 'alert_preference' column of 'saved_searches' in the schema cache",
    })).toBe(true)
  })

  it('runner plan skips visit-only searches and counts them', () => {
    const input = {
      listingsById: new Map([['p1', listing({})]]),
      events: [event({})],
      existingDedupeKeys: new Set<string>(),
    }
    const visitOnly = planSavedSearchMatches({
      ...input,
      searches: [{ ...runnerSearch, alertPreference: 'visit-only' as const }],
    })
    expect(visitOnly.matches).toHaveLength(0)
    expect(visitOnly.visitOnlySkipped).toBe(1)

    const runner = planSavedSearchMatches({
      ...input,
      searches: [
        { ...runnerSearch, alertPreference: 'runner' as const },
        { ...runnerSearch, id: 'srv-2', alertPreference: 'visit-only' as const },
      ],
    })
    expect(runner.matches).toHaveLength(1)
    expect(runner.visitOnlySkipped).toBe(1)
  })
})

describe('savedSearchNotificationCopy locale (Phase 38)', () => {
  it('english copy keeps romanian listing/search names and labels them', () => {
    const plan = planSavedSearchMatches({
      searches: [runnerSearch],
      listingsById: new Map([['p1', listing({})]]),
      events: [event({})],
      existingDedupeKeys: new Set<string>(),
    })
    const en = savedSearchNotificationCopy(plan.matches[0]!, 'en')
    expect(en.title).toContain('New match for')
    expect(en.title).toContain('Dorobanți 3 camere')
    expect(en.message).toContain('matches your saved search')
    expect(en.message).toContain('150,000 €')
    expect(en.message).toContain('not machine-translated')
    const ro = savedSearchNotificationCopy(plan.matches[0]!)
    expect(ro.title).toContain('Potrivire nouă')
    expect(ro.message).toContain('150.000 €')
  })
})

describe('Phase 52 organization rows', () => {
  const rowBase = {
    id: 'srv-1', user_id: 'u1', name: 'X', filters: { rooms: 2 },
    last_checked_at: null, check_snapshot: null,
    created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
  }

  it('savedSearchFromRow normalizes folder/tags and tolerates pre-migration rows', () => {
    const full = savedSearchFromRow({ ...rowBase, folder: '  Investiții ', tags: ['Urgent', 'urgent', 'x'.repeat(30)] })
    expect(full?.folder).toBe('Investiții')
    expect(full?.tags).toEqual(['Urgent'])
    const legacy = savedSearchFromRow(rowBase)
    expect(legacy?.folder).toBeUndefined()
    expect(legacy?.tags).toBeUndefined()
    const nulled = savedSearchFromRow({ ...rowBase, folder: null, tags: [] })
    expect(nulled?.folder).toBeUndefined()
    expect(nulled?.tags).toBeUndefined()
  })

  it('identity ignores folder/tags/alert preference (reorganizing never duplicates)', () => {
    const a = search({ folder: 'A', tags: ['x'], alertPreference: 'visit-only' })
    const b = search({ folder: 'B', tags: ['y'], alertPreference: 'runner' })
    expect(savedSearchIdentity(a)).toBe(savedSearchIdentity(b))
  })

  it('missing folder/tags columns read as schema-missing (tier fallback trigger)', () => {
    expect(isShortlistSchemaMissingError({
      code: 'PGRST204',
      message: "Could not find the 'folder' column of 'saved_searches' in the schema cache",
    })).toBe(true)
    expect(isShortlistSchemaMissingError({
      message: "column saved_searches.tags does not exist",
    })).toBe(true)
  })
})
