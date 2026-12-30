import { describe, expect, it } from 'vitest'
import { DEFAULT_FAVORITE_META, type FavoriteMeta } from '@/lib/shortlist'
import {
  buildSharedShortlistUrl,
  createShortlistComment,
  extractShareableShortlist,
  normalizeSharedIds,
  normalizeSharedTitle,
  parseSharedShortlist,
  parseShortlistCommentStore,
  sharedShortlistKey,
  SHARED_SHORTLIST_MAX_IDS,
  SHORTLIST_COMMENT_MAX_LENGTH,
} from '@/lib/shortlist-share'

const metaWithSecrets: Record<string, FavoriteMeta> = {
  a: {
    ...DEFAULT_FAVORITE_META,
    status: 'respins',
    note: 'NOTITA-SECRETA comision negociat',
    savedPrice: 123456,
    savedCurrency: 'EUR',
    savedAt: '2026-12-01T00:00:00.000Z',
  },
  b: { ...DEFAULT_FAVORITE_META, note: 'alta notita privata' },
}

describe('shared shortlist link (Phase 34)', () => {
  it('builds ids-only URL and round-trips', () => {
    const url = buildSharedShortlistUrl({ ids: ['a', 'b'], title: null })
    expect(url).toBe('/lista-partajata?ids=a%2Cb')
    expect(parseSharedShortlist(url.split('?')[1] ?? '')).toEqual({ ids: ['a', 'b'], title: null })
  })

  it('private notes/status/saved price never enter the share value or URL', () => {
    const shared = extractShareableShortlist(['a', 'b'], metaWithSecrets, 'De vizitat')
    expect(shared).toEqual({ ids: ['a', 'b'], title: 'De vizitat' })
    const url = decodeURIComponent(buildSharedShortlistUrl(shared))
    expect(url).not.toContain('NOTITA-SECRETA')
    expect(url).not.toContain('notita privata')
    expect(url).not.toContain('respins')
    expect(url).not.toContain('123456')
    expect(Object.keys(shared).sort()).toEqual(['ids', 'title'])
  })

  it('dedupes, drops invalid ids, caps at max, keeps order', () => {
    expect(normalizeSharedIds(['b', 'a', 'b', '', 'a b', 'x/y', null, 42, 'c-1_D'])).toEqual([
      'b',
      'a',
      'c-1_D',
    ])
    const many = Array.from({ length: 30 }, (_, i) => `id${i}`)
    expect(normalizeSharedIds(many)).toHaveLength(SHARED_SHORTLIST_MAX_IDS)
    expect(normalizeSharedIds(many)[0]).toBe('id0')
  })

  it('empty selection shares as the bare path, parsing back empty', () => {
    expect(buildSharedShortlistUrl({ ids: [], title: 'x' })).toBe('/lista-partajata')
    expect(parseSharedShortlist('')).toEqual({ ids: [], title: null })
    expect(parseSharedShortlist('?titlu=Doar+titlu')).toEqual({ ids: [], title: 'Doar titlu' })
  })

  it('title is cleaned and capped; blank becomes null', () => {
    expect(normalizeSharedTitle('  Apartamente\n de   vizitat ')).toBe('Apartamente de vizitat')
    expect(normalizeSharedTitle('   ')).toBeNull()
    expect(normalizeSharedTitle(undefined)).toBeNull()
    expect(normalizeSharedTitle('x'.repeat(200))).toHaveLength(60)
    const url = buildSharedShortlistUrl({ ids: ['a'], title: 'Lista Anei & co' })
    expect(parseSharedShortlist(url.split('?')[1] ?? '').title).toBe('Lista Anei & co')
  })

  it('crafted params (note-like) are ignored on parse, never surfaced', () => {
    const parsed = parseSharedShortlist('?ids=a,b&nota=secret&status=respins&pret=1')
    expect(parsed).toEqual({ ids: ['a', 'b'], title: null })
    expect(JSON.stringify(parsed)).not.toContain('secret')
  })

  it('malformed percent-encoding drops that id instead of throwing', () => {
    expect(parseSharedShortlist('?ids=a,%E0%A4%A,b').ids).toEqual(['a', 'b'])
  })

  it('comment key is order-insensitive and deduped', () => {
    expect(sharedShortlistKey(['b', 'a', 'b'])).toBe(sharedShortlistKey(['a', 'b']))
    expect(sharedShortlistKey([])).toBe('')
  })
})

describe('browser-local shortlist comments (Phase 34)', () => {
  const now = new Date('2026-12-30T10:00:00.000Z')

  it('creates a trimmed, capped comment with explicit fields', () => {
    const comment = createShortlistComment(
      { propertyId: 'a', authorLabel: '  Ana  ', body: '  luminos  ' },
      now,
      'c1',
    )
    expect(comment).toEqual({
      id: 'c1',
      propertyId: 'a',
      authorLabel: 'Ana',
      body: 'luminos',
      createdAt: '2026-12-30T10:00:00.000Z',
    })
    const long = createShortlistComment({ body: 'x'.repeat(900) }, now, 'c2')
    expect(long?.body).toHaveLength(SHORTLIST_COMMENT_MAX_LENGTH)
    expect(long?.propertyId).toBeNull()
    expect(long?.authorLabel).toBe('')
  })

  it('empty body or invalid property id never fabricates a comment target', () => {
    expect(createShortlistComment({ body: '   ' }, now, 'c1')).toBeNull()
    expect(createShortlistComment({ body: 42 }, now, 'c1')).toBeNull()
    expect(
      createShortlistComment({ propertyId: 'a/b', body: 'ok' }, now, 'c1')?.propertyId,
    ).toBeNull()
  })

  it('store parsing drops corrupt entries and keeps valid ones', () => {
    const store = parseShortlistCommentStore({
      'a,b': [
        { id: 'c1', propertyId: 'a', authorLabel: 'Ana', body: 'bun', createdAt: now.toISOString() },
        { id: '', body: 'fara id', createdAt: now.toISOString() },
        { id: 'c2', body: '', createdAt: now.toISOString() },
        { id: 'c3', body: 'data stricata', createdAt: 'nu-e-data' },
        'gunoi',
      ],
      '': [{ id: 'c9', body: 'cheie goala', createdAt: now.toISOString() }],
      stricat: 'nu e lista',
    })
    expect(Object.keys(store)).toEqual(['a,b'])
    expect(store['a,b']).toHaveLength(1)
    expect(store['a,b']?.[0]?.body).toBe('bun')
    expect(parseShortlistCommentStore(null)).toEqual({})
    expect(parseShortlistCommentStore([1, 2])).toEqual({})
  })
})
