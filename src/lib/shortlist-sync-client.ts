'use client'

import { LS_KEYS } from '@/lib/constants'
import { normalizeAlertPreference, readSavedSearches, SAVED_SEARCHES_UPDATED } from '@/lib/saved-searches'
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
const SAVED_SEARCH_COLUMNS =
  'id,user_id,name,filters,alert_preference,last_checked_at,check_snapshot,created_at,updated_at'
/** Pre-Phase-23 shape: used only when the alert_preference column is absent. */
const SAVED_SEARCH_COLUMNS_LEGACY =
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
  /**
   * True when searches synced but the Phase 23 alert_preference column
   * is not in the database yet: preferences stay in this browser and do
   * not reach the runner until the migration is applied. The UI must
   * say so instead of implying the choice is already enforced.
   */
  alertPreferenceMigrationPending: boolean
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
  if (!userId) return { state: 'signed-out', searches: localSearches, checks: localChecks, alertPreferenceMigrationPending: false }
  if (!isSupabaseConfigured) return { state: 'local-only', searches: localSearches, checks: localChecks, alertPreferenceMigrationPending: false }

  try {
    let alertPreferenceMigrationPending = false
    const first = await supabase
      .from('saved_searches')
      .select(SAVED_SEARCH_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    // Widened: the legacy retry below returns rows without the column.
    let data: unknown = first.data
    let error = first.error
    if (error && isShortlistSchemaMissingError(error)) {
      // Grace: the table exists but the Phase 23 column may not. Retry
      // with the legacy shape so searches keep syncing exactly as before;
      // only the alert preference waits for the migration. If the table
      // itself is missing, this retry fails the same way and the state
      // below reports migration-pending as before.
      const legacy = await supabase
        .from('saved_searches')
        .select(SAVED_SEARCH_COLUMNS_LEGACY)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      if (!legacy.error) {
        alertPreferenceMigrationPending = true
        data = legacy.data
        error = null
      }
    }
    if (error) {
      return {
        state: isShortlistSchemaMissingError(error) ? 'migration-pending' : 'error',
        searches: localSearches,
        checks: localChecks,
        alertPreferenceMigrationPending: false,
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
      const row = {
        user_id: userId,
        name: local.name.slice(0, 120),
        filters: local.filters,
        last_checked_at: check?.lastCheckedAt ?? null,
        check_snapshot: check ?? null,
      }
      const attempt = alertPreferenceMigrationPending
        ? await supabase
            .from('saved_searches')
            .insert(row)
            .select(SAVED_SEARCH_COLUMNS_LEGACY)
            .single()
        : await supabase
            .from('saved_searches')
            .insert({ ...row, alert_preference: normalizeAlertPreference(local.alertPreference) })
            .select(SAVED_SEARCH_COLUMNS)
            .single()
      let inserted: unknown = attempt.data
      let insertError = attempt.error
      if (insertError && !alertPreferenceMigrationPending && isShortlistSchemaMissingError(insertError)) {
        // Column vanished between select and insert (or select was
        // cached): fall back to the legacy shape for this and later rows.
        alertPreferenceMigrationPending = true
        const legacy = await supabase
          .from('saved_searches')
          .insert(row)
          .select(SAVED_SEARCH_COLUMNS_LEGACY)
          .single()
        inserted = legacy.data
        insertError = legacy.error
      }
      if (insertError || !inserted) {
        return {
          state: isShortlistSchemaMissingError(insertError) ? 'migration-pending' : 'error',
          searches: localSearches,
          checks: localChecks,
          alertPreferenceMigrationPending,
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

    // While the column is pending the server cannot hold the preference,
    // so the browser copy is the record: carry each local choice across
    // the merge (by identity, since ids may have been remapped) instead
    // of letting the legacy rows reset everyone to 'runner'.
    const finalSearches = alertPreferenceMigrationPending
      ? searches.map((search) => {
          const local = localSearches.find(
            (candidate) =>
              candidate.id === search.id ||
              savedSearchIdentity(candidate) === savedSearchIdentity(search),
          )
          return local?.alertPreference
            ? { ...search, alertPreference: local.alertPreference }
            : search
        })
      : searches

    writeLocalSearches(finalSearches)
    writeLocalChecks(checks)
    return { state: 'synced', searches: finalSearches, checks, alertPreferenceMigrationPending }
  } catch {
    return { state: 'error', searches: localSearches, checks: localChecks, alertPreferenceMigrationPending: false }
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
