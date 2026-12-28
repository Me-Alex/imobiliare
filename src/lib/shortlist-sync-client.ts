'use client'

import { LS_KEYS } from '@/lib/constants'
import { readSavedSearches, SAVED_SEARCHES_UPDATED } from '@/lib/saved-searches'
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
  metaToRowPatch,
  sanitizeCheckSnapshot,
  savedSearchFromRow,
  type FavoriteMetaRow,
  type SavedSearchRow,
  type ShortlistSyncState,
} from '@/lib/shortlist-sync'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import type { SavedSearch } from '@/lib/types'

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
const SAVED_SEARCH_COLUMNS =
  'id,user_id,name,filters,last_checked_at,check_snapshot,created_at,updated_at'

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
 */
export async function syncSavedSearches(userId: string | null): Promise<SavedSearchSyncResult> {
  let localSearches: SavedSearch[] = []
  try {
    localSearches = readSavedSearches()
  } catch {
    localSearches = []
  }
  const localChecks = readSavedSearchChecks()
  if (!userId) return { state: 'signed-out', searches: localSearches, checks: localChecks }
  if (!isSupabaseConfigured) return { state: 'local-only', searches: localSearches, checks: localChecks }

  try {
    const { data, error } = await supabase
      .from('saved_searches')
      .select(SAVED_SEARCH_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    if (error) {
      return {
        state: isShortlistSchemaMissingError(error) ? 'migration-pending' : 'error',
        searches: localSearches,
        checks: localChecks,
      }
    }

    const rows = (data ?? []) as SavedSearchRow[]
    const serverSearches = rows
      .map(savedSearchFromRow)
      .filter((s): s is SavedSearch => s !== null)
    const { upload, idMap } = mergeSavedSearches(serverSearches, localSearches)

    const uploaded: SavedSearch[] = []
    for (const local of upload) {
      const check = localChecks[local.id]
      const { data: inserted, error: insertError } = await supabase
        .from('saved_searches')
        .insert({
          user_id: userId,
          name: local.name.slice(0, 120),
          filters: local.filters,
          last_checked_at: check?.lastCheckedAt ?? null,
          check_snapshot: check ?? null,
        })
        .select(SAVED_SEARCH_COLUMNS)
        .single()
      if (insertError || !inserted) {
        return {
          state: isShortlistSchemaMissingError(insertError) ? 'migration-pending' : 'error',
          searches: localSearches,
          checks: localChecks,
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

    writeLocalSearches(searches)
    writeLocalChecks(checks)
    return { state: 'synced', searches, checks }
  } catch {
    return { state: 'error', searches: localSearches, checks: localChecks }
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
