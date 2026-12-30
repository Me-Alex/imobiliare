import {
  matchReasons,
  parseFavoriteMeta,
  type FavoriteMeta,
  type SavedSearchCheck,
} from '@/lib/shortlist'
import {
  normalizeAlertPreference,
  normalizeSavedSearchFolder,
  normalizeSavedSearchTags,
} from '@/lib/saved-searches'
import type { Property, SavedSearch, SavedSearchAlertPreference } from '@/lib/types'
import { isValidPolygon, normalizePolygon } from '@/lib/map-area'
import { fillTemplate, t, type Locale } from '@/lib/i18n'

/**
 * Shortlist DB sync (Phase 5 slice 4) — pure logic, no I/O.
 *
 * Favorite meta (status/note/price snapshot) moves from browser-local to
 * columns on Supabase `client_favorites`; saved searches move to a
 * `saved_searches` table (structured filters JSON + last-check snapshot).
 * Both keep the browser copy as cache/fallback: until the migration is
 * applied, or signed out, everything behaves exactly as before and the UI
 * labels the state honestly.
 *
 * Merge rule (favorite meta): the newer `updatedAt`/`meta_updated_at`
 * wins; a server row with no meta timestamp never overwrites non-default
 * local meta (that is the one-time local→DB migration), and local meta
 * for a property that is not a server favorite is never uploaded.
 *
 * Saved searches dedupe by normalized name + canonical filters JSON.
 * Server definitions win on conflict; local-only searches upload once.
 *
 * Privacy: notes and search criteria are private user data. They are
 * never put in notification/email bodies and never logged.
 */

export type ShortlistSyncState =
  | 'signed-out'
  | 'local-only'
  | 'migration-pending'
  | 'synced'
  | 'error'

export const SYNC_STATE_LABELS: Record<ShortlistSyncState, string> = {
  'signed-out': 'Doar în acest browser — autentifică-te pentru sincronizare în cont.',
  'local-only': 'Doar în acest browser.',
  'migration-pending':
    'Doar în acest browser deocamdată — sincronizarea în cont așteaptă activarea în baza de date.',
  synced: 'Sincronizat în contul tău — îl regăsești și pe alte dispozitive.',
  error: 'Sincronizarea nu a reușit acum — datele rămân salvate în acest browser.',
}

/** PostgREST/Postgres errors meaning "migration not applied yet". */
export function isShortlistSchemaMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const e = error as { code?: unknown; message?: unknown }
  const code = typeof e.code === 'string' ? e.code : ''
  const message = typeof e.message === 'string' ? e.message.toLowerCase() : ''
  // 42P01 undefined_table, 42703 undefined_column, PGRST204 column not in
  // schema cache, PGRST205 table not in schema cache.
  if (['42P01', '42703', 'PGRST204', 'PGRST205'].includes(code)) return true
  return (
    message.includes('saved_searches') ||
    message.includes('alert_preference') ||
    message.includes('folder') ||
    message.includes('tags') ||
    message.includes('shortlist_status') ||
    message.includes('shortlist_note') ||
    message.includes('meta_updated_at')
  ) && (message.includes('does not exist') || message.includes('not find') || message.includes('schema cache'))
}

// ─── Favorite meta rows ─────────────────────────────────────────────────

export interface FavoriteMetaRow {
  property_id: string
  shortlist_status: string | null
  shortlist_note: string | null
  saved_price: number | string | null
  saved_currency: string | null
  saved_at: string | null
  meta_updated_at: string | null
}

export function metaFromRow(row: FavoriteMetaRow): FavoriteMeta {
  return parseFavoriteMeta({
    status: row.shortlist_status ?? undefined,
    note: row.shortlist_note ?? '',
    savedPrice: row.saved_price == null ? null : Number(row.saved_price),
    savedCurrency: row.saved_currency,
    savedAt: row.saved_at,
    updatedAt: row.meta_updated_at,
  })
}

export function metaToRowPatch(meta: FavoriteMeta): Omit<FavoriteMetaRow, 'property_id'> {
  return {
    shortlist_status: meta.status,
    shortlist_note: meta.note,
    saved_price: meta.savedPrice,
    saved_currency: meta.savedCurrency,
    saved_at: meta.savedAt,
    meta_updated_at: meta.updatedAt,
  }
}

function isDefaultMeta(meta: FavoriteMeta): boolean {
  return (
    meta.status === 'favorit' &&
    meta.note === '' &&
    meta.savedPrice === null &&
    meta.savedAt === null
  )
}

export interface FavoriteMetaMerge {
  /** Merged meta per server-favorite property id (for local cache). */
  merged: Record<string, FavoriteMeta>
  /** Property ids whose local meta must be uploaded to the server. */
  uploadIds: string[]
}

/**
 * Merge server rows with the browser-local map. Only server favorites
 * participate; local meta for anything else stays local-only.
 */
export function mergeFavoriteMeta(
  serverRows: FavoriteMetaRow[],
  localMap: Record<string, FavoriteMeta>,
): FavoriteMetaMerge {
  const merged: Record<string, FavoriteMeta> = {}
  const uploadIds: string[] = []
  for (const row of serverRows) {
    const server = metaFromRow(row)
    const local = localMap[row.property_id]
    if (!local || isDefaultMeta(local)) {
      merged[row.property_id] = server
      continue
    }
    const localTime = local.updatedAt ? Date.parse(local.updatedAt) : NaN
    const serverTime = server.updatedAt ? Date.parse(server.updatedAt) : NaN
    if (Number.isFinite(localTime) && (!Number.isFinite(serverTime) || localTime > serverTime)) {
      merged[row.property_id] = local
      uploadIds.push(row.property_id)
    } else if (!Number.isFinite(serverTime) && isDefaultMeta(server)) {
      // Server row exists but meta was never written (pre-migration
      // favorite): local meta is the only copy — migrate it up.
      merged[row.property_id] = local
      uploadIds.push(row.property_id)
    } else {
      merged[row.property_id] = server
    }
  }
  return { merged, uploadIds }
}

// ─── Saved searches ─────────────────────────────────────────────────────

export interface SavedSearchRow {
  id: string
  user_id: string
  name: string
  filters: unknown
  /** Phase 23 column; absent/null in pre-migration rows (→ 'runner'). */
  alert_preference?: string | null
  /** Phase 52 columns; absent in pre-migration rows (→ no folder/tags). */
  folder?: string | null
  tags?: unknown
  last_checked_at: string | null
  check_snapshot: unknown
  created_at: string
  updated_at: string
}

const FILTER_KEYS = [
  'selectedType',
  'selectedZone',
  'priceRange',
  'priceRangeVersion',
  'rooms',
  'transaction',
  'featuredOnly',
  'sort',
  'minArea',
  'maxArea',
  'searchQuery',
  'virtualTourFilter',
  'mapPolygon',
] as const

/** Validate + strip unknown keys from a filters object (DB or local). */
export function sanitizeSavedSearchFilters(value: unknown): SavedSearch['filters'] | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const filters: Record<string, unknown> = {}
  for (const key of FILTER_KEYS) {
    if (raw[key] !== undefined) filters[key] = raw[key]
  }
  for (const key of ['selectedType', 'selectedZone', 'transaction', 'sort', 'minArea', 'maxArea', 'searchQuery'] as const) {
    const v = filters[key]
    if (v !== undefined && (typeof v !== 'string' || v.length > 200)) return null
  }
  if (filters.rooms !== undefined && (typeof filters.rooms !== 'number' || !Number.isFinite(filters.rooms) || filters.rooms < 0 || filters.rooms > 50)) return null
  if (filters.featuredOnly !== undefined && typeof filters.featuredOnly !== 'boolean') return null
  if (filters.virtualTourFilter !== undefined && !['all', 'with', 'without'].includes(filters.virtualTourFilter as string)) return null
  if (filters.priceRangeVersion !== undefined && filters.priceRangeVersion !== 2) return null
  if (filters.priceRange !== undefined) {
    const range = filters.priceRange
    if (!Array.isArray(range) || range.length !== 2) return null
    const [min, max] = range as unknown[]
    if (typeof min !== 'number' || !Number.isFinite(min) || min < 0) return null
    if (max !== null && (typeof max !== 'number' || !Number.isFinite(max) || max < min)) return null
  }
  if (filters.mapPolygon !== undefined) {
    // A stored polygon must be a valid simple polygon; anything else
    // invalidates the row rather than silently widening the search.
    if (!Array.isArray(filters.mapPolygon) || !isValidPolygon(filters.mapPolygon as never)) return null
    filters.mapPolygon = normalizePolygon(filters.mapPolygon as never)
  }
  return filters as SavedSearch['filters']
}

export function sanitizeCheckSnapshot(value: unknown): SavedSearchCheck | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Partial<SavedSearchCheck>
  if (typeof raw.lastCheckedAt !== 'string' || !Number.isFinite(Date.parse(raw.lastCheckedAt))) return null
  const seenIds = Array.isArray(raw.seenIds)
    ? raw.seenIds.filter((v): v is string => typeof v === 'string' && v.length <= 128).slice(0, 500)
    : []
  const prices: Record<string, number> = {}
  if (raw.prices && typeof raw.prices === 'object') {
    for (const [pid, price] of Object.entries(raw.prices).slice(0, 500)) {
      if (typeof price === 'number' && Number.isFinite(price) && price > 0) prices[pid] = price
    }
  }
  return { lastCheckedAt: raw.lastCheckedAt, seenIds, prices }
}

export function savedSearchFromRow(row: SavedSearchRow): SavedSearch | null {
  const filters = sanitizeSavedSearchFilters(row.filters)
  if (!filters || typeof row.name !== 'string' || !row.name.trim()) return null
  const folder = normalizeSavedSearchFolder(row.folder)
  const tags = normalizeSavedSearchTags(row.tags)
  return {
    id: row.id,
    name: row.name.slice(0, 120),
    filters,
    alertPreference: normalizeAlertPreference(row.alert_preference),
    ...(folder ? { folder } : {}),
    ...(tags.length ? { tags } : {}),
    createdAt: row.created_at,
  }
}

/** Canonical identity for dedupe: normalized name + sorted filters JSON.
 * Alert preference, folder and tags are deliberately excluded: changing
 * organization must never make the same search look like a new one. */
export function savedSearchIdentity(search: Pick<SavedSearch, 'name' | 'filters'>): string {
  const filters = sanitizeSavedSearchFilters(search.filters) ?? {}
  const canonical = Object.fromEntries(
    Object.entries(filters).sort(([a], [b]) => a.localeCompare(b)),
  )
  const name = search.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
  return `${name}|${JSON.stringify(canonical)}`
}

export interface SavedSearchMerge {
  /** Server searches + local-only searches not yet uploaded. */
  merged: SavedSearch[]
  /** Local searches to insert into the DB (one-time migration). */
  upload: SavedSearch[]
  /** Local id → server id, for carrying the check snapshot across. */
  idMap: Record<string, string>
}

export function mergeSavedSearches(
  serverSearches: SavedSearch[],
  localSearches: SavedSearch[],
): SavedSearchMerge {
  const byIdentity = new Map<string, SavedSearch>()
  for (const search of serverSearches) byIdentity.set(savedSearchIdentity(search), search)
  const upload: SavedSearch[] = []
  const idMap: Record<string, string> = {}
  for (const local of localSearches) {
    const existing = byIdentity.get(savedSearchIdentity(local))
    if (existing) {
      idMap[local.id] = existing.id
    } else {
      upload.push(local)
      byIdentity.set(savedSearchIdentity(local), local)
    }
  }
  return { merged: [...serverSearches, ...upload], upload, idMap }
}

// ─── Saved-search runner matching (pure) ────────────────────────────────

export interface SavedSearchForRunner {
  id: string
  userId: string
  email: string
  name: string
  filters: SavedSearch['filters']
  /** Phase 23: 'visit-only' searches are never matched by the runner. */
  alertPreference?: SavedSearchAlertPreference
  createdAt: string
}

export interface SavedSearchListing {
  id: string
  slug: string
  title: string
  description: string
  address: string
  zone: string
  type: string
  transaction: string
  price: number
  currency: string
  areaSqm: number
  rooms: number
  featured: boolean
  hasVirtualTour: boolean
  status: string
  isDemo?: boolean
  lat?: number | null
  lng?: number | null
}

export interface SavedSearchPriceEvent {
  id: string
  propertyId: string
  oldPrice: number | null
  newPrice: number
  currency: string
  oldCurrency?: string | null
  changedAt: string
  source: 'initial' | 'update' | 'admin' | 'import'
}

export interface SavedSearchMatch {
  search: SavedSearchForRunner
  listing: SavedSearchListing
  event: SavedSearchPriceEvent
  kind: 'saved_search_new' | 'saved_search_price_drop'
  dedupeKey: string
}

function listingAsProperty(listing: SavedSearchListing, price: number): Property {
  return {
    id: listing.id,
    title: listing.title,
    slug: listing.slug,
    description: listing.description,
    type: listing.type,
    transaction: listing.transaction,
    price,
    currency: listing.currency,
    areaSqm: listing.areaSqm,
    rooms: listing.rooms,
    bathrooms: 0,
    floor: null,
    yearBuilt: null,
    address: listing.address,
    zone: listing.zone,
    sector: null,
    city: '',
    lat: listing.lat ?? null,
    lng: listing.lng ?? null,
    status: listing.status,
    featured: listing.featured,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: null,
    virtualTour: listing.hasVirtualTour ? ({} as Property['virtualTour']) : null,
    isDemo: listing.isDemo ?? false,
    createdAt: '',
    updatedAt: '',
  }
}

export const MAX_SAVED_SEARCH_PER_USER_PER_RUN = 5
export const MAX_SAVED_SEARCH_PER_RUN = 200

/**
 * Match recorded price events against saved searches, mirroring the
 * price-alert semantics: `initial` after search creation = new match;
 * a same-currency decrease that newly satisfies or still satisfies the
 * criteria = price drop. Increases, currency switches, demo/unpublished,
 * and events at/before search creation never notify. EUR only, because
 * saved-search budgets are EUR-labelled like the catalog.
 */
export function planSavedSearchMatches(input: {
  searches: SavedSearchForRunner[]
  listingsById: Map<string, SavedSearchListing>
  events: SavedSearchPriceEvent[]
  existingDedupeKeys: Set<string>
}): {
  matches: SavedSearchMatch[]
  alreadyNotified: number
  deferredByCap: number
  /** Searches skipped because their owner chose visit-only alerts. */
  visitOnlySkipped: number
} {
  const matches: SavedSearchMatch[] = []
  let alreadyNotified = 0
  let deferredByCap = 0
  let visitOnlySkipped = 0
  const perUser = new Map<string, number>()
  const sortedEvents = [...input.events].sort((a, b) => a.changedAt.localeCompare(b.changedAt))

  for (const search of input.searches) {
    if (normalizeAlertPreference(search.alertPreference) === 'visit-only') {
      visitOnlySkipped += 1
      continue
    }
    for (const event of sortedEvents) {
      const listing = input.listingsById.get(event.propertyId)
      if (!listing || listing.isDemo || listing.status !== 'PUBLISHED') continue
      if (event.changedAt <= search.createdAt) continue
      if (event.currency !== 'EUR') continue
      if (event.oldCurrency && event.oldCurrency !== event.currency) continue

      const matchesNow = matchReasons(listingAsProperty(listing, event.newPrice), search.filters).matches
      if (!matchesNow) continue

      let kind: SavedSearchMatch['kind']
      if (event.source === 'initial' || event.oldPrice === null) {
        kind = 'saved_search_new'
      } else if (event.newPrice < event.oldPrice) {
        kind = 'saved_search_price_drop'
      } else {
        continue
      }

      const dedupeKey = `ss:${search.id}:${event.id}`
      if (input.existingDedupeKeys.has(dedupeKey)) {
        alreadyNotified += 1
        continue
      }
      const userCount = perUser.get(search.email) ?? 0
      if (userCount >= MAX_SAVED_SEARCH_PER_USER_PER_RUN || matches.length >= MAX_SAVED_SEARCH_PER_RUN) {
        deferredByCap += 1
        continue
      }
      perUser.set(search.email, userCount + 1)
      matches.push({ search, listing, event, kind, dedupeKey })
    }
  }
  return { matches, alreadyNotified, deferredByCap, visitOnlySkipped }
}

export function savedSearchNotificationCopy(
  match: SavedSearchMatch,
  locale: Locale = 'ro',
): { title: string; message: string } {
  const price = `${Math.round(match.event.newPrice).toLocaleString(locale === 'en' ? 'en-GB' : 'ro-RO')} €`
  const zone = match.listing.zone ? ` (${match.listing.zone})` : ''
  // Listing titles stay Romanian as published; English copy labels it.
  const note = locale === 'en' ? ` ${t(locale, 'alerts.listingTitleNote')}` : ''
  if (match.kind === 'saved_search_new') {
    return {
      title: fillTemplate(locale, 'alerts.savedNewTitle', { name: match.search.name }),
      message:
        fillTemplate(locale, 'alerts.savedNewMessage', {
          title: match.listing.title,
          zone,
          price,
          name: match.search.name,
        }) + note,
    }
  }
  const from = match.event.oldPrice
    ? `${Math.round(match.event.oldPrice).toLocaleString(locale === 'en' ? 'en-GB' : 'ro-RO')} €`
    : ''
  return {
    title: fillTemplate(locale, 'alerts.savedDropTitle', { name: match.search.name }),
    message:
      (from
        ? fillTemplate(locale, 'alerts.savedDropMessageFrom', {
            title: match.listing.title,
            zone,
            from,
            price,
            name: match.search.name,
          })
        : fillTemplate(locale, 'alerts.savedDropMessage', {
            title: match.listing.title,
            zone,
            price,
            name: match.search.name,
          })) + note,
  }
}
