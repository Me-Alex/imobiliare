import { buildCatalogUrl, type CatalogFilterState } from '@/lib/catalog-url'
import { LS_KEYS } from '@/lib/constants'
import { isValidPolygon } from '@/lib/map-area'
import { restorePriceRange } from '@/lib/property-price-range'
import type { SavedSearch, SavedSearchAlertPreference } from '@/lib/types'

export const SAVED_SEARCHES_UPDATED = 'pm-saved-searches-updated'
/** Phase 52 organization limits; the DB check constraints mirror them. */
export const SAVED_SEARCH_FOLDER_MAX = 40
export const SAVED_SEARCH_TAG_MAX = 24
export const SAVED_SEARCH_TAGS_MAX = 8
type Filters = SavedSearch['filters']
const types: Record<string, string> = { APARTMENT: 'Apartament', HOUSE: 'Casă', VILLA: 'Vilă', LAND: 'Teren', COMMERCIAL: 'Comercial' }
const sorts: Record<string, string> = { priceAsc: 'Preț crescător', priceDesc: 'Preț descrescător', areaDesc: 'Suprafață descrescătoare', newest: 'Cele mai noi' }
const number = (value: number) => value.toLocaleString('ro-RO')

/** Share the complete description between saving and restoring. */
export function describeSavedSearch(filters: Filters): string[] {
  const labels: string[] = []
  if (filters.transaction) labels.push(filters.transaction === 'RENT' ? 'Închiriere' : 'Vânzare')
  if (filters.selectedType) labels.push(types[filters.selectedType] || filters.selectedType)
  if (filters.selectedZone) labels.push(`Zonă: ${filters.selectedZone}`)
  if (filters.searchQuery?.trim()) labels.push(`Cuvinte: „${filters.searchQuery.trim()}”`)
  if (filters.rooms) labels.push(`${filters.rooms}+ camere`)
  const [min, max] = restorePriceRange(filters.priceRange, filters.priceRangeVersion)
  if (min > 0 && max !== null) labels.push(`Buget: ${number(min)}–${number(max)} €`)
  else if (min > 0) labels.push(`Buget: de la ${number(min)} €`)
  else if (max !== null) labels.push(`Buget: până la ${number(max)} €`)
  if (filters.minArea && filters.maxArea) labels.push(`Suprafață: ${number(Number(filters.minArea))}–${number(Number(filters.maxArea))} m²`)
  else if (filters.minArea) labels.push(`Suprafață: de la ${number(Number(filters.minArea))} m²`)
  else if (filters.maxArea) labels.push(`Suprafață: până la ${number(Number(filters.maxArea))} m²`)
  if (filters.featuredOnly) labels.push('Doar evidențiate')
  if (filters.virtualTourFilter && filters.virtualTourFilter !== 'all') labels.push(filters.virtualTourFilter === 'with' ? 'Cu tur virtual' : 'Fără tur virtual')
  if (filters.mapPolygon && filters.mapPolygon.length >= 3) labels.push('Zonă desenată pe hartă')
  labels.push(`Ordine: ${sorts[filters.sort || ''] || 'Cele mai noi'}`)
  return labels
}

export function savedSearchFilterError(filters: Filters): string | null {
  const [min, max] = restorePriceRange(filters.priceRange, filters.priceRangeVersion)
  if (!Number.isFinite(min) || min < 0 || (max !== null && (!Number.isFinite(max) || max < min))) return 'Corectează bugetul: limita maximă trebuie să fie cel puțin egală cu cea minimă.'
  const minArea = filters.minArea ? Number(filters.minArea) : 0
  const maxArea = filters.maxArea ? Number(filters.maxArea) : null
  if (!Number.isFinite(minArea) || minArea < 0 || (maxArea !== null && (!Number.isFinite(maxArea) || maxArea < minArea))) return 'Corectează suprafața: limita maximă trebuie să fie cel puțin egală cu cea minimă.'
  return null
}

export function readSavedSearches(): SavedSearch[] {
  const raw = window.localStorage.getItem(LS_KEYS.SAVED_SEARCHES)
  if (!raw) return []
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed) || !parsed.every(isSavedSearch)) throw new Error('Datele căutărilor salvate nu pot fi citite.')
  return parsed
}

function isSavedSearch(value: unknown): value is SavedSearch {
  if (!value || typeof value !== 'object') return false
  const search = value as SavedSearch
  if (typeof search.id !== 'string' || typeof search.name !== 'string' || typeof search.createdAt !== 'string' || !search.filters || typeof search.filters !== 'object') return false
  if (search.alertPreference !== undefined && !['runner', 'visit-only'].includes(search.alertPreference)) return false
  if (search.folder !== undefined && (typeof search.folder !== 'string' || search.folder.length > SAVED_SEARCH_FOLDER_MAX)) return false
  if (search.tags !== undefined && (!Array.isArray(search.tags) || search.tags.length > SAVED_SEARCH_TAGS_MAX || search.tags.some(tag => typeof tag !== 'string' || !tag.trim() || tag.length > SAVED_SEARCH_TAG_MAX))) return false
  const f = search.filters
  if (['selectedType', 'selectedZone', 'transaction', 'sort', 'minArea', 'maxArea', 'searchQuery'].some(key => f[key as keyof Filters] !== undefined && typeof f[key as keyof Filters] !== 'string')) return false
  if (f.rooms !== undefined && (typeof f.rooms !== 'number' || !Number.isFinite(f.rooms) || f.rooms < 0)) return false
  if (f.featuredOnly !== undefined && typeof f.featuredOnly !== 'boolean') return false
  if (f.virtualTourFilter !== undefined && !['all', 'with', 'without'].includes(f.virtualTourFilter)) return false
  if (f.priceRange !== undefined && (!Array.isArray(f.priceRange) || f.priceRange.length !== 2 || typeof f.priceRange[0] !== 'number' || (f.priceRange[1] !== null && typeof f.priceRange[1] !== 'number'))) return false
  return true
}

/** Read the latest list for every mutation and notify only after a successful write. */
export function updateSavedSearches(update: (current: SavedSearch[]) => SavedSearch[]): SavedSearch[] {
  const updated = update(readSavedSearches())
  window.localStorage.setItem(LS_KEYS.SAVED_SEARCHES, JSON.stringify(updated))
  window.dispatchEvent(new Event(SAVED_SEARCHES_UPDATED))
  return updated
}

export function restoreDeletedSearches(removed: SavedSearch[]): SavedSearch[] {
  return updateSavedSearches(current => {
    const ids = new Set(current.map(search => search.id))
    return [...removed.filter(search => !ids.has(search.id)), ...current]
  })
}

// ─── Phase 23: sharing, duplicate/rename, alert preference ─────────────

/** Catalog state for a saved search; the one mapping open/share reuse. */
export function catalogStateFromSavedSearch(
  search: Pick<SavedSearch, 'filters'>,
): Partial<CatalogFilterState> {
  const f = search.filters
  return {
    searchQuery: f.searchQuery ?? '',
    selectedZone: f.selectedZone ?? '',
    selectedType: f.selectedType ?? '',
    transaction: f.transaction ?? '',
    priceRange: restorePriceRange(f.priceRange, f.priceRangeVersion),
    rooms: f.rooms ?? 0,
    minArea: f.minArea ?? '',
    maxArea: f.maxArea ?? '',
    featuredOnly: f.featuredOnly ?? false,
    virtualTourFilter: f.virtualTourFilter ?? 'all',
    sort: f.sort ?? '',
    mapPolygon: f.mapPolygon ?? null,
    commuteDestination: null,
    commuteMaxMinutes: null,
    commuteDestination2: null,
    commuteMaxMinutes2: null,
    commuteFilterMode: 'each',
  }
}

const SHAREABLE_TYPES = new Set(Object.keys(types))
const SHAREABLE_TRANSACTIONS = new Set(['SALE', 'RENT'])
// Commute sorts ('commuteAsc' and the Phase 58 two-destination variants)
// are excluded: a saved search stores no commute destinations (those
// points are private and never saved), so the catalog would silently
// drop the sort — a shared link must reproduce the search or not exist.
const SHAREABLE_SORTS = new Set(['', ...Object.keys(sorts)])

function isIntegerString(value: string | undefined): boolean {
  return value === undefined || value === '' || /^\d+$/.test(value.trim())
}

/**
 * Why this search cannot be shared faithfully, or null when it can.
 * The catalog URL parser truncates/floors/drops some values; sharing
 * must refuse those instead of sending a different search than saved.
 */
export function savedSearchShareError(filters: Filters): string | null {
  const filterError = savedSearchFilterError(filters)
  if (filterError) return filterError
  if (filters.selectedType && !SHAREABLE_TYPES.has(filters.selectedType)) return 'Tipul de proprietate salvat nu poate fi pus în link.'
  if (filters.transaction && !SHAREABLE_TRANSACTIONS.has(filters.transaction)) return 'Tipul de tranzacție salvat nu poate fi pus în link.'
  if (!SHAREABLE_SORTS.has(filters.sort ?? '')) return 'Ordinea salvată nu poate fi pusă în link fără destinația de navetă.'
  if ((filters.searchQuery?.trim().length ?? 0) > 200) return 'Cuvintele de căutare sunt prea lungi pentru link.'
  if ((filters.selectedZone?.length ?? 0) > 120) return 'Zona salvată este prea lungă pentru link.'
  if ((filters.rooms ?? 0) > 20 || !Number.isInteger(filters.rooms ?? 0)) return 'Numărul de camere salvat nu poate fi pus în link.'
  const [min, max] = restorePriceRange(filters.priceRange, filters.priceRangeVersion)
  if (!Number.isInteger(min) || (max !== null && !Number.isInteger(max))) return 'Bugetul salvat trebuie să fie în euro întregi pentru link.'
  if (!isIntegerString(filters.minArea) || !isIntegerString(filters.maxArea)) return 'Suprafața salvată trebuie să fie în metri pătrați întregi pentru link.'
  if (filters.mapPolygon && !isValidPolygon(filters.mapPolygon)) return 'Zona desenată salvată nu mai este validă pentru link.'
  return null
}

/**
 * Shareable link for a saved search (Phase 23): catalog filters only.
 * The name, id, creation date, alert preference and check snapshot are
 * private and never enter the URL. Whoever opens the link sees the same
 * catalog filters and may save them as their own search; nothing about
 * the owner travels with it. Returns null when the filters cannot be
 * reproduced faithfully (see savedSearchShareError). `origin`, when a
 * valid http(s) origin, makes the link absolute; anything else (paths,
 * credentials, other schemes) is reduced to its origin or ignored.
 */
export function buildSavedSearchShareUrl(
  search: Pick<SavedSearch, 'filters'>,
  origin?: string | null,
): string | null {
  if (savedSearchShareError(search.filters)) return null
  const path = buildCatalogUrl(catalogStateFromSavedSearch(search))
  if (!origin) return path
  try {
    const url = new URL(origin)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return path
    return `${url.origin}${path}`
  } catch {
    return path
  }
}

/** Same length rule as the save dialog; the DB column allows 120. */
export const SAVED_SEARCH_NAME_MAX = 50

export function savedSearchNameError(
  name: string,
  existing: readonly SavedSearch[],
  excludeId?: string,
): string | null {
  const trimmed = name.trim()
  if (!trimmed) return 'Scrie un nume pentru căutare.'
  if (trimmed.length > SAVED_SEARCH_NAME_MAX) return `Numele poate avea maximum ${SAVED_SEARCH_NAME_MAX} de caractere.`
  const taken = existing.some(
    (search) => search.id !== excludeId && search.name.trim().toLocaleLowerCase('ro-RO') === trimmed.toLocaleLowerCase('ro-RO'),
  )
  if (taken) return 'Ai deja o căutare cu acest nume.'
  return null
}

/** Rename in a list; returns the new list, or null when invalid/absent. */
export function renameSavedSearch(
  list: readonly SavedSearch[],
  id: string,
  name: string,
): SavedSearch[] | null {
  if (!list.some((search) => search.id === id)) return null
  if (savedSearchNameError(name, list, id)) return null
  return list.map((search) => (search.id === id ? { ...search, name: name.trim() } : search))
}

function uniqueCopyName(name: string, existing: readonly SavedSearch[]): string {
  const taken = new Set(existing.map((search) => search.name.trim().toLocaleLowerCase('ro-RO')))
  for (let attempt = 1; ; attempt += 1) {
    const suffix = attempt === 1 ? ' (copie)' : ` (copie ${attempt})`
    const base = name.trim().slice(0, SAVED_SEARCH_NAME_MAX - suffix.length).trimEnd()
    const candidate = `${base}${suffix}`
    if (!taken.has(candidate.toLocaleLowerCase('ro-RO'))) return candidate
  }
}

/**
 * Duplicate a search: fresh id/date, unique "(copie)" name, deep-copied
 * filters, same alert preference, folder and tags. The check snapshot is NOT copied —
 * the copy has never been checked, and its first visit-time diff must
 * say so. Callers insert it at the head of the list.
 */
export function duplicateSavedSearch(
  search: SavedSearch,
  existing: readonly SavedSearch[],
  newId: string,
  now: string,
): SavedSearch {
  const filters: Filters = {
    ...search.filters,
    ...(search.filters.priceRange
      ? { priceRange: [search.filters.priceRange[0], search.filters.priceRange[1]] as Filters['priceRange'] }
      : {}),
    ...(search.filters.mapPolygon
      ? { mapPolygon: search.filters.mapPolygon.map((point) => ({ ...point })) }
      : {}),
  }
  return {
    id: newId,
    name: uniqueCopyName(search.name, existing),
    filters,
    ...(search.alertPreference ? { alertPreference: search.alertPreference } : {}),
    ...(search.folder ? { folder: search.folder } : {}),
    ...(search.tags?.length ? { tags: [...search.tags] } : {}),
    createdAt: now,
  }
}

/** Legacy searches (no stored preference) keep runner behaviour. */
export function normalizeAlertPreference(
  value: unknown,
): SavedSearchAlertPreference {
  return value === 'visit-only' ? 'visit-only' : 'runner'
}

export interface AlertPreferenceOption {
  value: SavedSearchAlertPreference
  label: string
  description: string
}

/**
 * The only alert modes offered, labelled by what actually happens.
 * There is no built-in scheduler: the runner runs when an external
 * scheduler (or an admin) invokes it, and only matches account-synced
 * searches when the service-role key is configured. Promising daily or
 * weekly delivery would be fake, so no such option exists.
 */
export const ALERT_PREFERENCE_OPTIONS: readonly AlertPreferenceOption[] = [
  {
    value: 'runner',
    label: 'La verificarea programată',
    description:
      'Poate genera notificări în cont când verificarea alertelor rulează. Programarea e externă, fără cadență garantată (nu promitem zilnic sau săptămânal); fără ea, noutățile se văd la vizită, aici.',
  },
  {
    value: 'visit-only',
    label: 'Doar la vizită (manual)',
    description:
      'Fără notificări din verificarea programată. Potrivirile noi și scăderile de preț apar doar când deschizi pagina de căutări salvate.',
  },
]

/** Set the alert mode in a list; null when the search is absent. */
export function setSavedSearchAlertPreference(
  list: readonly SavedSearch[],
  id: string,
  preference: SavedSearchAlertPreference,
): SavedSearch[] | null {
  if (!list.some((search) => search.id === id)) return null
  return list.map((search) =>
    search.id === id ? { ...search, alertPreference: preference } : search,
  )
}

// ─── Phase 52: folders/tags organization + bulk alert toggles ──────────

/** Trim + collapse inner whitespace; empty/absent folder means none. */
export function normalizeSavedSearchFolder(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const folder = value.trim().replace(/\s+/g, ' ').slice(0, SAVED_SEARCH_FOLDER_MAX).trimEnd()
  return folder || undefined
}

/**
 * Normalize a tag list from any source (UI, local storage, DB row):
 * trim/collapse, drop empties and overlong entries, dedupe
 * case-insensitively (Romanian locale, first spelling wins), cap count.
 */
export function normalizeSavedSearchTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const tags: string[] = []
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const tag = entry.trim().replace(/\s+/g, ' ')
    if (!tag || tag.length > SAVED_SEARCH_TAG_MAX) continue
    const key = tag.toLocaleLowerCase('ro-RO')
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
    if (tags.length >= SAVED_SEARCH_TAGS_MAX) break
  }
  return tags
}

export interface SavedSearchOrganization {
  folder?: string
  tags: string[]
}

export function savedSearchOrganization(
  search: Pick<SavedSearch, 'folder' | 'tags'>,
): SavedSearchOrganization {
  const folder = normalizeSavedSearchFolder(search.folder)
  return { ...(folder ? { folder } : {}), tags: normalizeSavedSearchTags(search.tags) }
}

/** Why this folder input cannot be saved, or null (empty = no folder). */
export function savedSearchFolderError(value: string): string | null {
  if (value.trim().replace(/\s+/g, ' ').length > SAVED_SEARCH_FOLDER_MAX) {
    return `Dosarul poate avea maximum ${SAVED_SEARCH_FOLDER_MAX} de caractere.`
  }
  return null
}

/**
 * Parse the comma-separated tags input. Refuses (rather than silently
 * truncating) overlong tags or too many tags, so what the user typed
 * is what gets saved — or they are told why not.
 */
export function parseSavedSearchTagsInput(
  value: string,
): { tags: string[]; error: string | null } {
  const parts = value.split(',').map((part) => part.trim().replace(/\s+/g, ' ')).filter(Boolean)
  if (parts.some((part) => part.length > SAVED_SEARCH_TAG_MAX)) {
    return { tags: [], error: `Fiecare etichetă poate avea maximum ${SAVED_SEARCH_TAG_MAX} de caractere.` }
  }
  if (new Set(parts.map((part) => part.toLocaleLowerCase('ro-RO'))).size > SAVED_SEARCH_TAGS_MAX) {
    return { tags: [], error: `Poți pune maximum ${SAVED_SEARCH_TAGS_MAX} etichete pe o căutare.` }
  }
  const tags = normalizeSavedSearchTags(parts)
  return { tags, error: null }
}

function sameOrganization(a: SavedSearchOrganization, b: SavedSearchOrganization): boolean {
  return a.folder === b.folder && a.tags.length === b.tags.length && a.tags.every((tag, i) => tag === b.tags[i])
}

export interface BulkSavedSearchResult {
  list: SavedSearch[]
  /** Ids whose stored value actually changed locally. */
  changedIds: string[]
  /** Ids already holding the requested value (no write needed for them). */
  unchangedIds: string[]
  /** Ids not present in the list (deleted meanwhile); never invented. */
  missingIds: string[]
}

function bulkApply(
  list: readonly SavedSearch[],
  ids: readonly string[],
  apply: (search: SavedSearch) => SavedSearch | null,
): BulkSavedSearchResult {
  const wanted = [...new Set(ids)]
  const present = new Set(list.map((search) => search.id))
  const changedIds: string[] = []
  const unchangedIds: string[] = []
  const next = list.map((search) => {
    if (!wanted.includes(search.id)) return search
    const updated = apply(search)
    if (!updated) {
      unchangedIds.push(search.id)
      return search
    }
    changedIds.push(search.id)
    return updated
  })
  return {
    list: next,
    changedIds,
    unchangedIds,
    missingIds: wanted.filter((id) => !present.has(id)),
  }
}

/**
 * Bulk alert-mode toggle (Phase 52). Local truth only: which searches
 * changed, which already had the mode, which were missing. Whether the
 * change reached the account (and thus the runner) is reported per
 * item by the sync layer — this function never claims delivery.
 */
export function bulkSetSavedSearchAlertPreference(
  list: readonly SavedSearch[],
  ids: readonly string[],
  preference: SavedSearchAlertPreference,
): BulkSavedSearchResult {
  return bulkApply(list, ids, (search) =>
    normalizeAlertPreference(search.alertPreference) === preference
      ? null
      : { ...search, alertPreference: preference },
  )
}

/** Bulk folder/tags assignment: replaces organization on each selected search. */
export function bulkSetSavedSearchOrganization(
  list: readonly SavedSearch[],
  ids: readonly string[],
  organization: SavedSearchOrganization,
): BulkSavedSearchResult {
  const target: SavedSearchOrganization = {
    ...(normalizeSavedSearchFolder(organization.folder)
      ? { folder: normalizeSavedSearchFolder(organization.folder) }
      : {}),
    tags: normalizeSavedSearchTags(organization.tags),
  }
  return bulkApply(list, ids, (search) => {
    if (sameOrganization(savedSearchOrganization(search), target)) return null
    const { folder: _folder, tags: _tags, ...rest } = search
    return {
      ...rest,
      ...(target.folder ? { folder: target.folder } : {}),
      ...(target.tags.length ? { tags: [...target.tags] } : {}),
    }
  })
}

/** Set organization on one search; null when absent. */
export function setSavedSearchOrganization(
  list: readonly SavedSearch[],
  id: string,
  organization: SavedSearchOrganization,
): SavedSearch[] | null {
  if (!list.some((search) => search.id === id)) return null
  return bulkSetSavedSearchOrganization(list, [id], organization).list
}

export interface SavedSearchOrganizationFacet {
  value: string
  count: number
}

/** Folders in use with counts, Romanian alphabetical; unfiled counted apart. */
export function savedSearchFolders(list: readonly SavedSearch[]): {
  folders: SavedSearchOrganizationFacet[]
  unfiledCount: number
} {
  const counts = new Map<string, number>()
  let unfiledCount = 0
  for (const search of list) {
    const folder = normalizeSavedSearchFolder(search.folder)
    if (!folder) unfiledCount += 1
    else counts.set(folder, (counts.get(folder) ?? 0) + 1)
  }
  const folders = [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value, 'ro-RO'))
  return { folders, unfiledCount }
}

export function savedSearchTags(list: readonly SavedSearch[]): SavedSearchOrganizationFacet[] {
  const counts = new Map<string, number>()
  for (const search of list) {
    for (const tag of normalizeSavedSearchTags(search.tags)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value, 'ro-RO'))
}

/**
 * Organization filter for the page: `folder` undefined = all folders,
 * null = only unfiled, string = that folder (exact, as stored);
 * `tag` undefined = all, string = searches carrying it (case-insensitive).
 */
export function filterSavedSearchesByOrganization(
  list: readonly SavedSearch[],
  filter: { folder?: string | null; tag?: string },
): SavedSearch[] {
  return list.filter((search) => {
    if (filter.folder !== undefined) {
      const folder = normalizeSavedSearchFolder(search.folder) ?? null
      if (folder !== filter.folder) return false
    }
    if (filter.tag !== undefined) {
      const wanted = filter.tag.toLocaleLowerCase('ro-RO')
      if (!normalizeSavedSearchTags(search.tags).some((tag) => tag.toLocaleLowerCase('ro-RO') === wanted)) return false
    }
    return true
  })
}

/** Per-item outcome of a bulk action, as reported to the user verbatim. */
export type BulkItemOutcome =
  | 'synced'
  | 'browser-only'
  | 'migration-pending'
  | 'sync-error'
  | 'unchanged'
  | 'missing'

export const BULK_ITEM_OUTCOME_LABELS: Record<BulkItemOutcome, string> = {
  synced: 'salvat în cont',
  'browser-only': 'salvat doar în acest browser',
  'migration-pending':
    'salvat în acest browser; se aplică în cont după activarea în baza de date',
  'sync-error': 'salvat în acest browser; sincronizarea în cont nu a reușit acum',
  unchanged: 'neschimbat (avea deja această setare)',
  missing: 'nu a mai fost găsit (probabil șters între timp)',
}

export interface BulkItemReport {
  id: string
  name: string
  outcome: BulkItemOutcome
}

/** Honest one-line summary: counts per outcome, never a blanket success. */
export function summarizeBulkItemReports(reports: readonly BulkItemReport[]): string {
  if (reports.length === 0) return 'Nicio căutare selectată.'
  const counts = new Map<BulkItemOutcome, number>()
  for (const report of reports) counts.set(report.outcome, (counts.get(report.outcome) ?? 0) + 1)
  const parts = [...counts.entries()].map(
    ([outcome, count]) => `${count} ${BULK_ITEM_OUTCOME_LABELS[outcome]}`,
  )
  return `Rezultat pentru ${reports.length} ${reports.length === 1 ? 'căutare' : 'căutări'}: ${parts.join('; ')}.`
}
