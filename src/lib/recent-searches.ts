import { LS_KEYS } from '@/lib/constants'
import { foldRo } from '@/lib/natural-search'

/**
 * Recent natural-language searches (Phase 11): browser-only.
 * Stored in localStorage on this device, never sent to the server.
 * Pure list helpers are exported for tests; storage wrappers mirror
 * recently-viewed.ts (storage failures never block searching).
 */

export interface RecentSearchEntry {
  query: string
  /** Catalog URL the query was applied as (/proprietati?…). */
  url: string
  /** ISO timestamp of when it was applied. */
  at: string
}

export const MAX_RECENT_SEARCHES = 8

export function parseRecentSearches(raw: string | null): RecentSearchEntry[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const entries: RecentSearchEntry[] = []
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) continue
      const row = item as Record<string, unknown>
      if (typeof row.query !== 'string' || !row.query.trim()) continue
      if (typeof row.url !== 'string' || !row.url.startsWith('/proprietati')) continue
      if (typeof row.at !== 'string' || Number.isNaN(Date.parse(row.at))) continue
      entries.push({ query: row.query.slice(0, 300), url: row.url.slice(0, 1000), at: row.at })
    }
    return entries.slice(0, MAX_RECENT_SEARCHES)
  } catch {
    return []
  }
}

export function addRecentSearch(
  current: RecentSearchEntry[],
  entry: RecentSearchEntry,
): RecentSearchEntry[] {
  const key = foldRo(entry.query.trim())
  if (!key) return current
  return [entry, ...current.filter((item) => foldRo(item.query.trim()) !== key)]
    .slice(0, MAX_RECENT_SEARCHES)
}

export function getRecentSearches(): RecentSearchEntry[] {
  if (typeof window === 'undefined') return []
  try {
    return parseRecentSearches(window.localStorage.getItem(LS_KEYS.RECENT_SEARCHES))
  } catch {
    return []
  }
}

export function rememberRecentSearch(query: string, url: string): RecentSearchEntry[] {
  if (typeof window === 'undefined') return []
  const updated = addRecentSearch(getRecentSearches(), {
    query: query.trim(), url, at: new Date().toISOString(),
  })
  try {
    window.localStorage.setItem(LS_KEYS.RECENT_SEARCHES, JSON.stringify(updated))
  } catch {
    // Storage disabled: the search itself still applied.
  }
  return updated
}

export function clearRecentSearches(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(LS_KEYS.RECENT_SEARCHES)
  } catch {
    // In-memory list is cleared by the caller regardless.
  }
}
