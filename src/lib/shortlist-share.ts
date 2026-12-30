import { LS_KEYS } from '@/lib/constants'
import type { FavoriteMeta } from '@/lib/shortlist'

/**
 * Shortlist collaboration (Phase 34) — pure logic + browser storage.
 *
 * Share link: `/lista-partajata?ids=a,b,c[&titlu=…]` — property ids and an
 * optional owner-chosen public title ONLY. The owner's private data
 * (note, status, saved price/date — `FavoriteMeta`, account-synced via
 * shortlist-sync) has no field in `SharedShortlist`, so it cannot enter
 * the URL by construction; `extractShareableShortlist` is the one door
 * from favorites+meta to a shareable value and it drops meta entirely.
 * Read-only: the recipient page offers no edit of the owner's list, and
 * anyone holding the link can see those listings (they are public
 * listings; the selection itself is what the link reveals).
 *
 * Comments: there is no account infrastructure that fits an anonymous
 * link recipient (`deal_messages` is deal-scoped to authenticated
 * participants), and an anon-writable table would be a spam/privacy
 * liability, so comments are **browser-local**, keyed by the list's id
 * set, and labelled as such everywhere. The recipient's comments are
 * never sent to the owner and vice versa — nothing here syncs, and the
 * UI must never imply otherwise. No migration.
 */

export const SHARED_SHORTLIST_PATH = '/lista-partajata'
export const SHARED_SHORTLIST_MAX_IDS = 12
export const SHARED_SHORTLIST_TITLE_MAX = 60
export const SHORTLIST_COMMENT_MAX_LENGTH = 500
export const SHORTLIST_COMMENT_AUTHOR_MAX = 40
export const SHORTLIST_COMMENTS_MAX_PER_LIST = 100

/** The complete shareable payload. Deliberately no note/status/price. */
export interface SharedShortlist {
  ids: string[]
  /** Owner-chosen public title, or null for the neutral default. */
  title: string | null
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

export function isShareablePropertyId(id: unknown): id is string {
  return typeof id === 'string' && ID_PATTERN.test(id)
}

/** Dedupe (order kept), drop invalid, cap. Invalid ids are never sent. */
export function normalizeSharedIds(ids: readonly unknown[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const id of ids) {
    if (!isShareablePropertyId(id) || seen.has(id)) continue
    seen.add(id)
    result.push(id)
    if (result.length >= SHARED_SHORTLIST_MAX_IDS) break
  }
  return result
}

/** Collapse whitespace/control chars; empty → null; cap length. */
export function normalizeSharedTitle(title: unknown): string | null {
  if (typeof title !== 'string') return null
  const cleaned = title.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!cleaned) return null
  return cleaned.slice(0, SHARED_SHORTLIST_TITLE_MAX).trim() || null
}

/**
 * The one door from the owner's favorites (+ private meta) to a shareable
 * value. `metaMap` is accepted so callers pass what they hold, and is
 * intentionally unused beyond that: notes/status/saved prices stay home.
 */
export function extractShareableShortlist(
  favoriteIds: readonly string[],
  metaMap: Readonly<Record<string, FavoriteMeta>>,
  title?: string | null,
): SharedShortlist {
  void metaMap // private by construction — never read into the share value
  return { ids: normalizeSharedIds(favoriteIds), title: normalizeSharedTitle(title) }
}

export function buildSharedShortlistUrl(shared: SharedShortlist): string {
  const ids = normalizeSharedIds(shared.ids)
  if (ids.length === 0) return SHARED_SHORTLIST_PATH
  const params = new URLSearchParams()
  params.set('ids', ids.join(','))
  const title = normalizeSharedTitle(shared.title)
  if (title) params.set('titlu', title)
  return `${SHARED_SHORTLIST_PATH}?${params.toString()}`
}

/**
 * Parse a share link. Unknown params (incl. anything note-like a crafted
 * link might carry) are ignored, never surfaced.
 */
export function parseSharedShortlist(search: string): SharedShortlist {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const rawIds = (params.get('ids') ?? '').split(',').map((id) => {
    try {
      return decodeURIComponent(id.trim())
    } catch {
      return ''
    }
  })
  return { ids: normalizeSharedIds(rawIds), title: normalizeSharedTitle(params.get('titlu')) }
}

/** Stable key for one list's local comments; order-insensitive. */
export function sharedShortlistKey(ids: readonly string[]): string {
  return [...normalizeSharedIds(ids)].sort().join(',')
}

// ─── Browser-local comments ─────────────────────────────────────────────

export interface ShortlistComment {
  id: string
  /** Property the comment is about, or null for the whole list. */
  propertyId: string | null
  /** Self-typed display label, stored only here; '' = unlabelled. */
  authorLabel: string
  body: string
  createdAt: string
}

export const SHORTLIST_COMMENTS_HONESTY =
  'Comentariile sunt salvate doar în acest browser. Nu sunt trimise proprietarului listei și nu le vede nimeni altcineva — nu există sincronizare pentru ele.'

export function normalizeCommentAuthor(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SHORTLIST_COMMENT_AUTHOR_MAX)
    .trim()
}

/** Returns the comment to store, or null when the body is empty/invalid. */
export function createShortlistComment(
  input: { propertyId?: string | null; authorLabel?: unknown; body: unknown },
  now: Date = new Date(),
  id: string = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `c-${now.getTime()}`,
): ShortlistComment | null {
  if (typeof input.body !== 'string') return null
  const body = input.body.trim().slice(0, SHORTLIST_COMMENT_MAX_LENGTH).trim()
  if (!body) return null
  return {
    id,
    propertyId: isShareablePropertyId(input.propertyId) ? input.propertyId : null,
    authorLabel: normalizeCommentAuthor(input.authorLabel),
    body,
    createdAt: now.toISOString(),
  }
}

export function parseShortlistComment(value: unknown): ShortlistComment | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<ShortlistComment>
  if (typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.body !== 'string' || !raw.body.trim()) return null
  if (typeof raw.createdAt !== 'string' || !Number.isFinite(Date.parse(raw.createdAt))) return null
  return {
    id: raw.id.slice(0, 80),
    propertyId: isShareablePropertyId(raw.propertyId) ? raw.propertyId : null,
    authorLabel: normalizeCommentAuthor(raw.authorLabel),
    body: raw.body.trim().slice(0, SHORTLIST_COMMENT_MAX_LENGTH),
    createdAt: raw.createdAt,
  }
}

/** Whole store: listKey → comments (oldest first). Corrupt → empty. */
export function parseShortlistCommentStore(
  value: unknown,
): Record<string, ShortlistComment[]> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: Record<string, ShortlistComment[]> = {}
  for (const [key, list] of Object.entries(value as Record<string, unknown>)) {
    if (!key || !Array.isArray(list)) continue
    const comments = list
      .map(parseShortlistComment)
      .filter((c): c is ShortlistComment => c !== null)
      .slice(-SHORTLIST_COMMENTS_MAX_PER_LIST)
    if (comments.length) result[key] = comments
  }
  return result
}

export function readShortlistComments(ids: readonly string[]): ShortlistComment[] {
  try {
    const raw = window.localStorage.getItem(LS_KEYS.SHORTLIST_COMMENTS)
    if (!raw) return []
    return parseShortlistCommentStore(JSON.parse(raw))[sharedShortlistKey(ids)] ?? []
  } catch {
    return []
  }
}

function writeCommentStore(store: Record<string, ShortlistComment[]>): boolean {
  try {
    window.localStorage.setItem(LS_KEYS.SHORTLIST_COMMENTS, JSON.stringify(store))
    return true
  } catch {
    return false
  }
}

/** Append locally; returns the updated list, or null if storage failed. */
export function addShortlistComment(
  ids: readonly string[],
  comment: ShortlistComment,
): ShortlistComment[] | null {
  const key = sharedShortlistKey(ids)
  if (!key) return null
  let store: Record<string, ShortlistComment[]> = {}
  try {
    const raw = window.localStorage.getItem(LS_KEYS.SHORTLIST_COMMENTS)
    if (raw) store = parseShortlistCommentStore(JSON.parse(raw))
  } catch {
    store = {}
  }
  const next = [...(store[key] ?? []), comment].slice(-SHORTLIST_COMMENTS_MAX_PER_LIST)
  store[key] = next
  return writeCommentStore(store) ? next : null
}

export function removeShortlistComment(
  ids: readonly string[],
  commentId: string,
): ShortlistComment[] | null {
  const key = sharedShortlistKey(ids)
  if (!key) return null
  let store: Record<string, ShortlistComment[]> = {}
  try {
    const raw = window.localStorage.getItem(LS_KEYS.SHORTLIST_COMMENTS)
    if (raw) store = parseShortlistCommentStore(JSON.parse(raw))
  } catch {
    return null
  }
  const next = (store[key] ?? []).filter((c) => c.id !== commentId)
  if (next.length) store[key] = next
  else delete store[key]
  return writeCommentStore(store) ? next : null
}
