import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ALERT_PREFERENCE_OPTIONS,
  bulkSetSavedSearchAlertPreference,
  bulkSetSavedSearchOrganization,
  filterSavedSearchesByOrganization,
  normalizeSavedSearchFolder,
  normalizeSavedSearchTags,
  parseSavedSearchTagsInput,
  savedSearchFolders,
  savedSearchTags,
  summarizeBulkItemReports,
  buildSavedSearchShareUrl,
  describeSavedSearch,
  duplicateSavedSearch,
  normalizeAlertPreference,
  readSavedSearches,
  renameSavedSearch,
  restoreDeletedSearches,
  savedSearchFilterError,
  savedSearchNameError,
  savedSearchShareError,
  setSavedSearchAlertPreference,
  updateSavedSearches,
} from './saved-searches'
import { parseCatalogParams } from './catalog-url'
import type { SavedSearch } from './types'

const search = (id: string): SavedSearch => ({ id, name: id, filters: {}, createdAt: '2026-09-10T00:00:00Z' })

describe('saved search criteria', () => {
  it('distinguishes one-sided budgets and preserves zero and versioned million limits', () => {
    expect(describeSavedSearch({ priceRange: [100, null] })).toContain('Buget: de la 100 €')
    expect(describeSavedSearch({ priceRange: [0, 100] })).toContain('Buget: până la 100 €')
    expect(describeSavedSearch({ priceRange: [0, 0], priceRangeVersion: 2 })).toContain('Buget: până la 0 €')
    expect(describeSavedSearch({ priceRange: [0, 1_000_000], priceRangeVersion: 2 })).toContain('Buget: până la 1.000.000 €')
    expect(describeSavedSearch({ priceRange: [0, 1_000_000] })).toEqual(['Ordine: Cele mai noi'])
  })
  it('describes criteria omitted by the old panel, including ordering', () => {
    expect(describeSavedSearch({ searchQuery: 'curte', minArea: '50', maxArea: '150', featuredOnly: true, virtualTourFilter: 'without', sort: 'priceAsc' })).toEqual([
      'Cuvinte: „curte”', 'Suprafață: 50–150 m²', 'Doar evidențiate', 'Fără tur virtual', 'Ordine: Preț crescător',
    ])
  })
  it('prevents inverted or nonnumeric bounds while accepting zero and unlimited', () => {
    expect(savedSearchFilterError({ priceRange: [101, 100] })).toContain('bugetul')
    expect(savedSearchFilterError({ minArea: '101', maxArea: '100' })).toContain('suprafața')
    expect(savedSearchFilterError({ minArea: 'invalid' })).toContain('suprafața')
    expect(savedSearchFilterError({ priceRange: [0, 0], priceRangeVersion: 2 })).toBeNull()
    expect(savedSearchFilterError({ priceRange: [2_000_000, null] })).toBeNull()
  })
})

describe('saved search persistence and recovery', () => {
  let raw: string | null
  const notify = vi.fn()
  const write = vi.fn((_key: string, value: string) => { raw = value })
  beforeEach(() => {
    raw = null
    notify.mockClear()
    write.mockClear()
    vi.stubGlobal('window', { localStorage: { getItem: () => raw, setItem: write }, dispatchEvent: notify })
  })
  afterEach(() => vi.unstubAllGlobals())
  it('does not overwrite damaged or incompatible storage', () => {
    for (const value of ['{broken', '{}', '[null]', JSON.stringify([{ ...search('a'), filters: { searchQuery: 3 } }])]) {
      raw = value
      expect(() => updateSavedSearches(() => [search('new')])).toThrow()
      expect(raw).toBe(value)
    }
    expect(write).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })
  it('reports storage failure without notifying a successful change', () => {
    raw = JSON.stringify([search('existing')])
    write.mockImplementationOnce(() => { throw new Error('Quota exceeded') })
    expect(() => updateSavedSearches(() => [])).toThrow('Quota exceeded')
    expect(readSavedSearches()).toEqual([search('existing')])
    expect(notify).not.toHaveBeenCalled()
  })
  it('mutates the latest list and undo retains subsequent additions and edits', () => {
    raw = JSON.stringify([search('a'), search('b')])
    updateSavedSearches(current => current.filter(item => item.id !== 'a'))
    // Another tab saves a search and restores/changes an existing identifier.
    raw = JSON.stringify([{ ...search('b'), name: 'edited elsewhere' }, search('c')])
    restoreDeletedSearches([search('a'), search('b')])
    expect(readSavedSearches()).toEqual([search('a'), { ...search('b'), name: 'edited elsewhere' }, search('c')])
    expect(notify).toHaveBeenCalledTimes(2)
  })
})

describe('shareable saved-search link (Phase 23)', () => {
  const full: SavedSearch = {
    id: 'private-id-123',
    name: 'Numele meu privat',
    alertPreference: 'visit-only',
    createdAt: '2026-12-01T00:00:00Z',
    filters: {
      transaction: 'RENT', selectedType: 'APARTMENT', selectedZone: 'Dorobanți',
      searchQuery: 'curte', rooms: 3, priceRange: [500, 1200], priceRangeVersion: 2,
      minArea: '50', maxArea: '120', featuredOnly: true,
      virtualTourFilter: 'with', sort: 'priceAsc',
    },
  }

  it('carries filters only — never name, id, preference or dates', () => {
    const url = buildSavedSearchShareUrl(full, 'https://hqsimobiliare.ro')
    expect(url).not.toBeNull()
    expect(url).not.toContain('privat')
    expect(url).not.toContain('private-id-123')
    expect(url).not.toContain('visit-only')
    expect(url).not.toContain('2026-12-01')
    const parsed = parseCatalogParams(new URL(url as string).searchParams)
    expect(parsed).toMatchObject({
      transaction: 'RENT', selectedType: 'APARTMENT', selectedZone: 'Dorobanți',
      searchQuery: 'curte', rooms: 3, priceRange: [500, 1200],
      minArea: '50', maxArea: '120', featuredOnly: true,
      virtualTourFilter: 'with', sort: 'priceAsc',
    })
  })

  it('includes a valid drawn polygon and round-trips it', () => {
    const polygon = [
      { lat: 44.44, lng: 26.09 }, { lat: 44.44, lng: 26.11 },
      { lat: 44.46, lng: 26.11 }, { lat: 44.46, lng: 26.09 },
    ]
    const url = buildSavedSearchShareUrl({ filters: { mapPolygon: polygon } })
    expect(url).toContain('poligon=')
    const parsed = parseCatalogParams(new URLSearchParams((url as string).split('?')[1]))
    expect(parsed.mapPolygon).toEqual(polygon)
  })

  it('empty filters share as the plain catalog', () => {
    expect(buildSavedSearchShareUrl({ filters: {} })).toBe('/proprietati')
  })

  it('refuses filters the catalog URL would silently change', () => {
    const cases: SavedSearch['filters'][] = [
      { sort: 'commuteAsc' },
      { selectedType: 'CASTLE' },
      { transaction: 'LEASE' },
      { priceRange: [100.5, 200], priceRangeVersion: 2 },
      { minArea: '50.5' },
      { rooms: 21 },
      { searchQuery: 'x'.repeat(201) },
      { selectedZone: 'z'.repeat(121) },
      { mapPolygon: [{ lat: 44.44, lng: 26.09 }, { lat: 44.45, lng: 26.1 }] },
      { priceRange: [300, 200], priceRangeVersion: 2 },
    ]
    for (const filters of cases) {
      expect(savedSearchShareError(filters)).not.toBeNull()
      expect(buildSavedSearchShareUrl({ filters })).toBeNull()
    }
  })

  it('reduces origins to scheme+host and ignores unsafe ones', () => {
    expect(buildSavedSearchShareUrl({ filters: { rooms: 2 } }, 'https://example.ro/un/path?q=1'))
      .toBe('https://example.ro/proprietati?camere=2')
    expect(buildSavedSearchShareUrl({ filters: { rooms: 2 } }, 'javascript:alert(1)'))
      .toBe('/proprietati?camere=2')
    expect(buildSavedSearchShareUrl({ filters: { rooms: 2 } }, 'not a url'))
      .toBe('/proprietati?camere=2')
  })
})

describe('duplicate and rename (Phase 23)', () => {
  const base: SavedSearch = {
    id: 'a', name: 'Dorobanți', alertPreference: 'visit-only',
    createdAt: '2026-12-01T00:00:00Z',
    filters: { rooms: 3, priceRange: [0, 200000], priceRangeVersion: 2, mapPolygon: [
      { lat: 44.44, lng: 26.09 }, { lat: 44.44, lng: 26.11 }, { lat: 44.46, lng: 26.11 },
    ] },
  }

  it('duplicate gets fresh identity, unique copy name, deep-copied filters', () => {
    const copy = duplicateSavedSearch(base, [base], 'b', '2026-12-29T00:00:00Z')
    expect(copy).toMatchObject({ id: 'b', name: 'Dorobanți (copie)', alertPreference: 'visit-only', createdAt: '2026-12-29T00:00:00Z' })
    const second = duplicateSavedSearch(base, [base, copy], 'c', '2026-12-29T00:00:00Z')
    expect(second.name).toBe('Dorobanți (copie 2)')
    copy.filters.rooms = 9
    if (copy.filters.priceRange) copy.filters.priceRange[1] = 1
    if (copy.filters.mapPolygon?.[0]) copy.filters.mapPolygon[0].lat = 0
    expect(base.filters.rooms).toBe(3)
    expect(base.filters.priceRange?.[1]).toBe(200000)
    expect(base.filters.mapPolygon?.[0]?.lat).toBe(44.44)
  })

  it('copy names stay within the 50-character limit', () => {
    const long = { ...base, name: 'x'.repeat(50) }
    const copy = duplicateSavedSearch(long, [long], 'b', '2026-12-29T00:00:00Z')
    expect(copy.name.length).toBeLessThanOrEqual(50)
    expect(copy.name.endsWith('(copie)')).toBe(true)
  })

  it('rename validates presence, length and uniqueness (own name allowed)', () => {
    const list = [base, { ...base, id: 'b', name: 'Militari' }]
    expect(renameSavedSearch(list, 'a', '  Aviatorilor ')?.[0]?.name).toBe('Aviatorilor')
    expect(renameSavedSearch(list, 'a', 'Dorobanți')).not.toBeNull()
    expect(renameSavedSearch(list, 'a', 'militari')).toBeNull()
    expect(renameSavedSearch(list, 'a', '   ')).toBeNull()
    expect(renameSavedSearch(list, 'a', 'x'.repeat(51))).toBeNull()
    expect(renameSavedSearch(list, 'missing', 'Nou')).toBeNull()
    expect(savedSearchNameError('', list)).toContain('nume')
  })
})

describe('alert preference honesty (Phase 23)', () => {
  it('legacy and unknown values keep runner behaviour', () => {
    expect(normalizeAlertPreference(undefined)).toBe('runner')
    expect(normalizeAlertPreference(null)).toBe('runner')
    expect(normalizeAlertPreference('daily')).toBe('runner')
    expect(normalizeAlertPreference('visit-only')).toBe('visit-only')
  })

  it('offers exactly the two modes that exist, with no cadence promise', () => {
    expect(ALERT_PREFERENCE_OPTIONS.map((option) => option.value)).toEqual(['runner', 'visit-only'])
    const runner = ALERT_PREFERENCE_OPTIONS[0]
    expect(runner?.description).toContain('fără cadență garantată')
    expect(runner?.description).toContain('nu promitem zilnic sau săptămânal')
    for (const option of ALERT_PREFERENCE_OPTIONS) {
      expect(option.label.toLowerCase()).not.toMatch(/zilnic|săptămânal|instant/)
    }
  })

  it('sets the preference in a list and rejects unknown ids', () => {
    const list = [search('a'), search('b')]
    const next = setSavedSearchAlertPreference(list, 'b', 'visit-only')
    expect(next?.[1]?.alertPreference).toBe('visit-only')
    expect(next?.[0]?.alertPreference).toBeUndefined()
    expect(setSavedSearchAlertPreference(list, 'missing', 'visit-only')).toBeNull()
  })

  it('stored preferences are validated on read', () => {
    let raw: string | null = JSON.stringify([{ ...search('a'), alertPreference: 'visit-only' }])
    vi.stubGlobal('window', {
      localStorage: { getItem: () => raw, setItem: () => undefined },
      dispatchEvent: () => undefined,
    })
    expect(readSavedSearches()[0]?.alertPreference).toBe('visit-only')
    raw = JSON.stringify([{ ...search('a'), alertPreference: 'daily' }])
    expect(() => readSavedSearches()).toThrow()
    vi.unstubAllGlobals()
  })
})

describe('Phase 52 folders/tags organization', () => {
  const organized = (id: string, folder?: string, tags?: string[]): SavedSearch => ({
    ...search(id),
    ...(folder ? { folder } : {}),
    ...(tags ? { tags } : {}),
  })

  it('normalizes folder and tags (trim, collapse, dedupe ro case-insensitive, caps)', () => {
    expect(normalizeSavedSearchFolder('  Investiții   2027 ')).toBe('Investiții 2027')
    expect(normalizeSavedSearchFolder('   ')).toBeUndefined()
    expect(normalizeSavedSearchFolder(42)).toBeUndefined()
    expect(normalizeSavedSearchTags([' Urgent ', 'urgent', '', 'a'.repeat(25), 7, 'Cu curte']))
      .toEqual(['Urgent', 'Cu curte'])
    expect(normalizeSavedSearchTags(Array.from({ length: 12 }, (_, i) => `t${i}`))).toHaveLength(8)
    expect(normalizeSavedSearchTags('urgent')).toEqual([])
  })

  it('parses tags input refusing overlong/too many instead of truncating silently', () => {
    expect(parseSavedSearchTagsInput('urgent, Cu curte, URGENT')).toEqual({
      tags: ['urgent', 'Cu curte'],
      error: null,
    })
    expect(parseSavedSearchTagsInput('a'.repeat(25)).error).toContain('maximum 24')
    expect(parseSavedSearchTagsInput('1,2,3,4,5,6,7,8,9').error).toContain('maximum 8')
    expect(parseSavedSearchTagsInput('')).toEqual({ tags: [], error: null })
  })

  it('facets and filter by folder (incl. unfiled) and tag', () => {
    const list = [
      organized('a', 'Investiții', ['urgent']),
      organized('b', 'Investiții', ['Cu curte']),
      organized('c', undefined, ['URGENT']),
      organized('d'),
    ]
    expect(savedSearchFolders(list)).toEqual({
      folders: [{ value: 'Investiții', count: 2 }],
      unfiledCount: 2,
    })
    expect(savedSearchTags(list)).toContainEqual({ value: 'urgent', count: 1 })
    expect(filterSavedSearchesByOrganization(list, { folder: 'Investiții' }).map((s) => s.id)).toEqual(['a', 'b'])
    expect(filterSavedSearchesByOrganization(list, { folder: null }).map((s) => s.id)).toEqual(['c', 'd'])
    expect(filterSavedSearchesByOrganization(list, { tag: 'urgent' }).map((s) => s.id)).toEqual(['a', 'c'])
    expect(filterSavedSearchesByOrganization(list, {})).toHaveLength(4)
  })

  it('bulk organization replaces, reports changed/unchanged/missing honestly', () => {
    const list = [organized('a', 'Vechi', ['x']), organized('b', 'Nou', ['y']), organized('c')]
    const result = bulkSetSavedSearchOrganization(list, ['a', 'b', 'ghost', 'a'], {
      folder: 'Nou',
      tags: ['y'],
    })
    expect(result.changedIds).toEqual(['a'])
    expect(result.unchangedIds).toEqual(['b'])
    expect(result.missingIds).toEqual(['ghost'])
    expect(result.list[0]).toMatchObject({ folder: 'Nou', tags: ['y'] })
    expect(result.list[2]?.folder).toBeUndefined()
    // Clearing organization removes the fields entirely.
    const cleared = bulkSetSavedSearchOrganization(result.list, ['a'], { tags: [] })
    expect(cleared.list[0]?.folder).toBeUndefined()
    expect(cleared.list[0]?.tags).toBeUndefined()
  })

  it('duplicate copies folder/tags (deep) and share link never carries them', () => {
    const source = organized('a', 'Secret', ['privat'])
    const copy = duplicateSavedSearch(source, [source], 'new-id', '2026-12-30T00:00:00Z')
    expect(copy.folder).toBe('Secret')
    expect(copy.tags).toEqual(['privat'])
    copy.tags?.push('alt')
    expect(source.tags).toEqual(['privat'])
    const url = buildSavedSearchShareUrl({ ...source, filters: { selectedZone: 'Dorobanți' } })
    expect(url).not.toContain('Secret')
    expect(url).not.toContain('privat')
  })

  it('stored organization is validated on read', () => {
    let raw: string | null = JSON.stringify([organized('a', 'Dosar', ['urgent'])])
    vi.stubGlobal('window', {
      localStorage: { getItem: () => raw, setItem: () => undefined },
      dispatchEvent: () => undefined,
    })
    expect(readSavedSearches()[0]).toMatchObject({ folder: 'Dosar', tags: ['urgent'] })
    raw = JSON.stringify([{ ...search('a'), tags: ['ok', 3] }])
    expect(() => readSavedSearches()).toThrow()
    raw = JSON.stringify([{ ...search('a'), folder: 'x'.repeat(41) }])
    expect(() => readSavedSearches()).toThrow()
    vi.unstubAllGlobals()
  })
})

describe('Phase 52 bulk alert toggles', () => {
  it('reports changed/unchanged/missing per item, legacy counts as runner', () => {
    const list: SavedSearch[] = [
      search('legacy'),
      { ...search('visit'), alertPreference: 'visit-only' },
      { ...search('runner'), alertPreference: 'runner' },
    ]
    const result = bulkSetSavedSearchAlertPreference(
      list,
      ['legacy', 'visit', 'runner', 'ghost'],
      'visit-only',
    )
    expect(result.changedIds).toEqual(['legacy', 'runner'])
    expect(result.unchangedIds).toEqual(['visit'])
    expect(result.missingIds).toEqual(['ghost'])
    expect(result.list.map((s) => s.alertPreference)).toEqual(['visit-only', 'visit-only', 'visit-only'])
    // Original list untouched.
    expect(list[0]?.alertPreference).toBeUndefined()
  })

  it('summary counts outcomes, never a blanket success', () => {
    const summary = summarizeBulkItemReports([
      { id: 'a', name: 'A', outcome: 'synced' },
      { id: 'b', name: 'B', outcome: 'sync-error' },
      { id: 'c', name: 'C', outcome: 'unchanged' },
    ])
    expect(summary).toContain('3 căutări')
    expect(summary).toContain('1 salvat în cont')
    expect(summary).toContain('sincronizarea în cont nu a reușit')
    expect(summarizeBulkItemReports([])).toBe('Nicio căutare selectată.')
  })
})
