import { describe, expect, it } from 'vitest'
import {
  MAX_RECENT_SEARCHES, addRecentSearch, parseRecentSearches,
  type RecentSearchEntry,
} from './recent-searches'

const entry = (query: string): RecentSearchEntry => ({
  query, url: '/proprietati?camere=3', at: '2026-12-29T08:00:00.000Z',
})

describe('recent searches (browser-only)', () => {
  it('dedupes diacritics-insensitively and keeps newest first', () => {
    const list = addRecentSearch([entry('apartament în Titan')], entry('Apartament in Titan'))
    expect(list).toHaveLength(1)
    expect(list[0]!.query).toBe('Apartament in Titan')
  })

  it('caps the list', () => {
    let list: RecentSearchEntry[] = []
    for (let i = 0; i < MAX_RECENT_SEARCHES + 3; i += 1) list = addRecentSearch(list, entry(`q${i}`))
    expect(list).toHaveLength(MAX_RECENT_SEARCHES)
    expect(list[0]!.query).toBe(`q${MAX_RECENT_SEARCHES + 2}`)
  })

  it('rejects malformed stored rows instead of trusting localStorage', () => {
    expect(parseRecentSearches(null)).toEqual([])
    expect(parseRecentSearches('not json')).toEqual([])
    expect(parseRecentSearches(JSON.stringify([
      entry('ok'),
      { query: 'evil', url: 'https://example.com', at: '2026-12-29T08:00:00.000Z' },
      { query: 42, url: '/proprietati', at: '2026-12-29T08:00:00.000Z' },
      { query: 'bad date', url: '/proprietati', at: 'ieri' },
    ]))).toEqual([entry('ok')])
  })
})
