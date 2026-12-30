'use client'

import { LS_KEYS } from '@/lib/constants'
import {
  normalizeAlertPreference,
  normalizeSavedSearchFolder,
  normalizeSavedSearchTags,
  readSavedSearches,
  SAVED_SEARCHES_UPDATED,
  type SavedSearchOrganization,
} from '@/lib/saved-searches'
import {
  readFavoriteMetaMap,
  readSavedSearchChecks,
  SAVED_SEARCH_CHECKS_UPDATED,
  SHORTLIST_META_UPDATED,
  type FavoriteMeta,
  type SavedSearchCheck,
} from '@/lib/shortlist'
import {
  isShortlistSchemaMissingError,
  mergeFavoriteMeta,
  mergeSavedSearches,
  savedSearchIdentity,
  metaToRowPatch,
  sanitizeCheckSnapshot,
  savedSearchFromRow,
  type FavoriteMetaRow,
  type SavedSearchRow,
  type ShortlistSyncState,
} from '@/lib/shortlist-sync'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import type { SavedSearch, SavedSearchAlertPreference } from '@/lib/types'

/**
 * Client orchestration for shortlist DB sync (Phase 5 slice 4).
 *
 * The browser copy is always kept (cache + signed-out/pre-migration
 * behavior). When signed in and the migration is applied, server state
 * merges in and local-only data uploads once; the returned state drives
 * the honest sync label in the UI. Notes/criteria are never logged.
 */

const FAVORITE_META_COLUMNS =
  'property_id,shortlist_status,shortlist_note,saved_price,saved_currency,saved_at,meta_updated_at'
/**
 * Column tiers by migration state (applied in timestamp order):
 * full (Phase 52 folder/tags + Phase 23 alert_preference),
 * alert-only (Phase 23 applied, Phase 52 pending), legacy (neither).
 * Each tier is tried only when the previous one reports a missing
 * column, so searches keep syncing exactly as before at every stage.
 */
type SavedSearchColumnsTier = 'full' | 'alert-only' | 'legacy'
const SAVED_SEARCH_COLUMNS: Record<SavedSearchColumnsTier, string> = {
  full: 'id,user_id,name,filters,alert_preference,folder,tags,last_checked_at,check_snapshot,created_at,updated_at',
  'alert-only':
    'id,user_id,name,filters,alert_preference,last_checked_at,check_snapshot,created_at,updated_at',
  legacy: 'id,user_id,name,filters,last_checked_at,check_snapshot,created_at,updated_at',
}
const TIER_ORDER: SavedSearchColumnsTier[] = ['full', 'alert-only', 'legacy']

function writeLocalMetaMap(map: Record<string, FavoriteMeta>): void {
  try {
    window.localStorage.setItem(LS_KEYS.SHORTLIST_META, JSON.stringify(map))
    window.dispatchEvent(new Event(SHORTLIST_META_UPDATED))
  } catch {
    // Storage unavailable: server copy (when synced) is the record.
  }
}

/**
 * Merge server favorite meta with the browser map and upload local-only
 * meta for server favorites. Returns the sync state for the UI label.
 */
export async function syncFavoriteMeta(userId: string | null): Promise<ShortlistSyncState> {
  if (!userId) return 'signed-out'
  if (!isSupabaseConfigured) return 'local-only'
  try {
    const { data, error } = await supabase
      .from('client_favorites')
      .select(FAVORITE_META_COLUMNS)
      .eq('user_id', userId)
    if (error) return isShortlistSchemaMissingError(error) ? 'migration-pending' : 'error'

    const rows = (data ?? []) as FavoriteMetaRow[]
    const localMap = readFavoriteMetaMap()
    const { merged, uploadIds } = mergeFavoriteMeta(rows, localMap)

    for (const propertyId of uploadIds) {
      const meta = merged[propertyId]
      if (!meta) continue
      const { error: updateError } = await supabase
        .from('client_favorites')
        .update(metaToRowPatch(meta))
        .eq('user_id', userId)
        .eq('property_id', propertyId)
      if (updateError) {
        return isShortlistSchemaMissingError(updateError) ? 'migration-pending' : 'error'
      }
    }

    // Server favorites take the merged value; local-only entries (demo or
    // not-yet-server favorites) stay as they are in this browser.
    writeLocalMetaMap({ ...localMap, ...merged })
    return 'synced'
  } catch {
    return 'error'
  }
}

/** Push one favorite's local meta to the server after an edit. */
export async function pushFavoriteMeta(
  userId: string | null,
  propertyId: string,
): Promise<ShortlistSyncState> {
  if (!userId) return 'signed-out'
  if (!isSupabaseConfigured) return 'local-only'
  const meta = readFavoriteMetaMap()[propertyId]
  if (!meta) return 'local-only'
  try {
    const { data, error } = await supabase
      .from('client_favorites')
      .update(metaToRowPatch(meta))
      .eq('user_id', userId)
      .eq('property_id', propertyId)
      .select('property_id')
    if (error) return isShortlistSchemaMissingError(error) ? 'migration-pending' : 'error'
    // No server row (demo listing / favorite not yet persisted): the meta
    // stays browser-local and the label must say so.
    return data && data.length > 0 ? 'synced' : 'local-only'
  } catch {
    return 'error'
  }
}

export interface SavedSearchSyncResult {
  state: ShortlistSyncState
  searches: SavedSearch[]
  checks: Record<string, SavedSearchCheck>
  /**
   * True when searches synced but the Phase 23 alert_preference column
   * is not in the database yet: preferences stay in this browser and do
   * not reach the runner until the migration is applied. The UI must
   * say so instead of implying the choice is already enforced.
   */
  alertPreferenceMigrationPending: boolean
  /**
   * True when searches synced but the Phase 52 folder/tags columns are
   * not in the database yet: organization stays in this browser (and
   * is carried across merges) until the migration is applied.
   */
  organizationMigrationPending: boolean
}

function writeLocalSearches(searches: SavedSearch[]): void {
  try {
    window.localStorage.setItem(LS_KEYS.SAVED_SEARCHES, JSON.stringify(searches))
    window.dispatchEvent(new Event(SAVED_SEARCHES_UPDATED))
  } catch {
    // See writeLocalMetaMap.
  }
}

function writeLocalChecks(checks: Record<string, SavedSearchCheck>): void {
  try {
    window.localStorage.setItem(LS_KEYS.SAVED_SEARCH_CHECKS, JSON.stringify(checks))
    window.dispatchEvent(new Event(SAVED_SEARCH_CHECKS_UPDATED))
  } catch {
    // See writeLocalMetaMap.
  }
}

/**
 * Merge server saved searches (+ check snapshots) with the browser copy,
 * uploading local-only searches once. Server definitions win; the newer
 * check snapshot wins per search.
 *
 * Column-tier grace (Phase 52): the full column list is tried first;
 * on a missing-column error the Phase 23 list, then the legacy list.
 * Whichever fields the database cannot hold yet (alert preference
 * and/or folder/tags) stay in this browser, are carried across the
 * merge, and are reported as migration-pending so the UI labels them
 * honestly instead of implying account sync.
 */
export async function syncSavedSearches(userId: string | null): Promise<SavedSearchSyncResult> {
  let localSearches: SavedSearch[] = []
  try {
    localSearches = readSavedSearches()
  } catch {
    localSearches = []
  }
  const localChecks = readSavedSearchChecks()
  const idle = { searches: localSearches, checks: localChecks, alertPreferenceMigrationPending: false, organizationMigrationPending: false }
  if (!userId) return { state: 'signed-out', ...idle }
  if (!isSupabaseConfigured) return { state: 'local-only', ...idle }

  try {
    let tier: SavedSearchColumnsTier = 'full'
    let data: unknown = null
    let error: unknown = null
    for (const candidate of TIER_ORDER) {
      const attempt = await supabase
        .from('saved_searches')
        .select(SAVED_SEARCH_COLUMNS[candidate])
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      tier = candidate
      data = attempt.data
      error = attempt.error
      if (!error || !isShortlistSchemaMissingError(error)) break
      // Missing column (or table): try the next older shape. If the
      // table itself is missing, every tier fails the same way and
      // the state below reports migration-pending as before.
    }
    if (error) {
      return {
        state: isShortlistSchemaMissingError(error) ? 'migration-pending' : 'error',
        ...idle,
      }
    }
    const alertPreferenceMigrationPending = () => tier === 'legacy'
    const organizationMigrationPending = () => tier !== 'full'

    const rows = (data ?? []) as SavedSearchRow[]
    const serverSearches = rows
      .map(savedSearchFromRow)
      .filter((s): s is SavedSearch => s !== null)
    const { upload, idMap } = mergeSavedSearches(serverSearches, localSearches)

    const uploaded: SavedSearch[] = []
    for (const local of upload) {
      const check = localChecks[local.id]
      const baseRow = {
        user_id: userId,
        name: local.name.slice(0, 120),
        filters: local.filters,
        last_checked_at: check?.lastCheckedAt ?? null,
        check_snapshot: check ?? null,
      }
      const rowForTier = (t: SavedSearchColumnsTier): Record<string, unknown> => ({
        ...baseRow,
        ...(t !== 'legacy'
          ? { alert_preference: normalizeAlertPreference(local.alertPreference) }
          : {}),
        ...(t === 'full'
          ? {
              folder: normalizeSavedSearchFolder(local.folder) ?? null,
              tags: normalizeSavedSearchTags(local.tags),
            }
          : {}),
      })
      let inserted: unknown = null
      let insertError: unknown = null
      // Insert at the current tier; if a column vanished between
      // select and insert (or the schema cache was stale), downgrade
      // the tier for this and later rows and retry the same search.
      for (;;) {
        const attempt = await supabase
          .from('saved_searches')
          .insert(rowForTier(tier))
          .select(SAVED_SEARCH_COLUMNS[tier])
          .single()
        inserted = attempt.data
        insertError = attempt.error
        if (!insertError || !isShortlistSchemaMissingError(insertError)) break
        const nextTier = TIER_ORDER[TIER_ORDER.indexOf(tier) + 1]
        if (!nextTier) break
        tier = nextTier
      }
      if (insertError || !inserted) {
        return {
          state: isShortlistSchemaMissingError(insertError) ? 'migration-pending' : 'error',
          searches: localSearches,
          checks: localChecks,
          alertPreferenceMigrationPending: alertPreferenceMigrationPending(),
          organizationMigrationPending: organizationMigrationPending(),
        }
      }
      const saved = savedSearchFromRow(inserted as SavedSearchRow)
      if (saved) {
        uploaded.push(saved)
        idMap[local.id] = saved.id
      }
    }

    const searches = [...serverSearches, ...uploaded]
    // Checks: server snapshot vs local (carried across idMap), newer wins.
    const checks: Record<string, SavedSearchCheck> = {}
    for (const row of rows) {
      const snapshot = sanitizeCheckSnapshot(row.check_snapshot)
      if (snapshot) checks[row.id] = snapshot
    }
    for (const [localId, check] of Object.entries(localChecks)) {
      const serverId = idMap[localId] ?? localId
      const existing = checks[serverId]
      if (!existing || check.lastCheckedAt > existing.lastCheckedAt) {
        checks[serverId] = check
      }
    }
    // Push newer local snapshots up so other devices see them.
    for (const row of rows) {
      const check = checks[row.id]
      const serverSnapshot = sanitizeCheckSnapshot(row.check_snapshot)
      if (check && (!serverSnapshot || check.lastCheckedAt > serverSnapshot.lastCheckedAt)) {
        await supabase
          .from('saved_searches')
          .update({ last_checked_at: check.lastCheckedAt, check_snapshot: check })
          .eq('user_id', userId)
          .eq('id', row.id)
      }
    }

    // While a column is pending the server cannot hold that field, so
    // the browser copy is the record: carry each local value across
    // the merge (by identity, since ids may have been remapped)
    // instead of letting older-shape rows reset it.
    const finalSearches =
      alertPreferenceMigrationPending() || organizationMigrationPending()
        ? searches.map((search) => {
            const local = localSearches.find(
              (candidate) =>
                candidate.id === search.id ||
                savedSearchIdentity(candidate) === savedSearchIdentity(search),
            )
            if (!local) return search
            const folder = normalizeSavedSearchFolder(local.folder)
            const tags = normalizeSavedSearchTags(local.tags)
            return {
              ...search,
              ...(alertPreferenceMigrationPending() && local.alertPreference
                ? { alertPreference: local.alertPreference }
                : {}),
              ...(organizationMigrationPending() && folder ? { folder } : {}),
              ...(organizationMigrationPending() && tags.length ? { tags } : {}),
            }
          })
        : searches

    writeLocalSearches(finalSearches)
    writeLocalChecks(checks)
    return {
      state: 'synced',
      searches: finalSearches,
      checks,
      alertPreferenceMigrationPending: alertPreferenceMigrationPending(),
      organizationMigrationPending: organizationMigrationPending(),
    }
  } catch {
    return { state: 'error', ...idle }
  }
}

/** Persist a saved-search definition change (create is handled by sync). */
export async function pushSavedSearchDelete(
  userId: string | null,
  searchId: string,
): Promise<ShortlistSyncState> {
  if (!userId) return 'signed-out'
  if (!isSupabaseConfigured) return 'local-only'
  try {
    const { error } = await supabase
      .from('saved_searches')
      .delete()
      .eq('user_id', userId)
      .eq('id', searchId)
    if (error) return isShortlistSchemaMissingError(error) ? 'migration-pending' : 'error'
    return 'synced'
  } catch {
    return 'error'
  }
}

/** Persist a visit-time check snapshot for one saved search. */
export async function pushSavedSearchCheck(
  userId: string | null,
  searchId: string,
  check: SavedSearchCheck,
): Promise<ShortlistSyncState> {
  if (!userId) return 'signed-out'
  if (!isSupabaseConfigured) return 'local-only'
  try {
    const { data, error } = await supabase
      .from('saved_searches')
      .update({ last_checked_at: check.lastCheckedAt, check_snapshot: check })
      .eq('user_id', userId)
      .eq('id', searchId)
      .select('id')
    if (error) return isShortlistSchemaMissingError(error) ? 'migration-pending' : 'error'
    return data && data.length > 0 ? 'synced' : 'local-only'
  } catch {
    return 'error'
  }
}

/**
 * Persist a rename (Phase 23). 'local-only' means no server row matched
 * (not yet uploaded): the caller then runs syncSavedSearches, which
 * uploads the renamed search. On 'error'/'migration-pending' the caller
 * must NOT sync — the server still holds the old name, and identity
 * dedupe would upload the renamed copy as a second search.
 */
export async function pushSavedSearchRename(
  userId: string | null,
  searchId: string,
  name: string,
): Promise<ShortlistSyncState> {
  if (!userId) return 'signed-out'
  if (!isSupabaseConfigured) return 'local-only'
  try {
    const { data, error } = await supabase
      .from('saved_searches')
      .update({ name: name.slice(0, 120) })
      .eq('user_id', userId)
      .eq('id', searchId)
      .select('id')
    if (error) return isShortlistSchemaMissingError(error) ? 'migration-pending' : 'error'
    return data && data.length > 0 ? 'synced' : 'local-only'
  } catch {
    return 'error'
  }
}

/**
 * Persist an alert-preference change (Phase 23). 'migration-pending'
 * means the column is not in the database yet: the choice stays in this
 * browser and the runner keeps its previous behaviour until the
 * migration lands — callers must label that, not imply enforcement.
 * 'local-only' (no server row yet) is safe to follow with a sync, which
 * uploads the search with its preference; identity dedupe ignores the
 * preference, so no duplicate can result.
 */
export async function pushSavedSearchAlertPreference(
  userId: string | null,
  searchId: string,
  preference: SavedSearchAlertPreference,
): Promise<ShortlistSyncState> {
  if (!userId) return 'signed-out'
  if (!isSupabaseConfigured) return 'local-only'
  try {
    const { data, error } = await supabase
      .from('saved_searches')
      .update({ alert_preference: preference })
      .eq('user_id', userId)
      .eq('id', searchId)
      .select('id')
    if (error) return isShortlistSchemaMissingError(error) ? 'migration-pending' : 'error'
    return data && data.length > 0 ? 'synced' : 'local-only'
  } catch {
    return 'error'
  }
}

/**
 * Persist a folder/tags change (Phase 52). 'migration-pending' means
 * the columns are not in the database yet: organization stays in this
 * browser (carried across sync merges) until the migration lands —
 * callers must label that, not imply account sync. 'local-only' (no
 * server row yet) is safe to follow with a sync, which uploads the
 * search with its organization; identity dedupe ignores folder/tags,
 * so no duplicate can result.
 */
export async function pushSavedSearchOrganization(
  userId: string | null,
  searchId: string,
  organization: SavedSearchOrganization,
): Promise<ShortlistSyncState> {
  if (!userId) return 'signed-out'
  if (!isSupabaseConfigured) return 'local-only'
  try {
    const { data, error } = await supabase
      .from('saved_searches')
      .update({
        folder: normalizeSavedSearchFolder(organization.folder) ?? null,
        tags: normalizeSavedSearchTags(organization.tags),
      })
      .eq('user_id', userId)
      .eq('id', searchId)
      .select('id')
    if (error) return isShortlistSchemaMissingError(error) ? 'migration-pending' : 'error'
    return data && data.length > 0 ? 'synced' : 'local-only'
  } catch {
    return 'error'
  }
}

export interface BulkPushItemResult {
  id: string
  state: ShortlistSyncState
}

/**
 * Bulk alert-preference push (Phase 52): one update per search,
 * sequentially, each result reported separately. A failure on one
 * item never stops or masks the others, and nothing here claims the
 * runner will deliver — 'synced' only means the account row holds
 * the preference for whenever the externally scheduled runner runs
 * (which also needs the service-role configuration server-side).
 */
export async function pushSavedSearchAlertPreferencesBulk(
  userId: string | null,
  items: readonly { id: string; preference: SavedSearchAlertPreference }[],
): Promise<BulkPushItemResult[]> {
  const results: BulkPushItemResult[] = []
  for (const item of items) {
    results.push({
      id: item.id,
      state: await pushSavedSearchAlertPreference(userId, item.id, item.preference),
    })
  }
  return results
}

/** Bulk folder/tags push (Phase 52): same per-item honesty as above. */
export async function pushSavedSearchOrganizationsBulk(
  userId: string | null,
  items: readonly { id: string; organization: SavedSearchOrganization }[],
): Promise<BulkPushItemResult[]> {
  const results: BulkPushItemResult[] = []
  for (const item of items) {
    results.push({
      id: item.id,
      state: await pushSavedSearchOrganization(userId, item.id, item.organization),
    })
  }
  return results
}
