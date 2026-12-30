import { buildCatalogUrl, type CatalogFilterState } from '@/lib/catalog-url'
import { LS_KEYS } from '@/lib/constants'
import { isValidPolygon } from '@/lib/map-area'
import { restorePriceRange } from '@/lib/property-price-range'
import type { SavedSearch, SavedSearchAlertPreference } from '@/lib/types'

export const SAVED_SEARCHES_UPDATED = 'pm-saved-searches-updated'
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
  if (filters.featuredOnly) labels.push('Doar populare')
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
  }
}

const SHAREABLE_TYPES = new Set(Object.keys(types))
const SHAREABLE_TRANSACTIONS = new Set(['SALE', 'RENT'])
// 'commuteAsc' is excluded: a saved search stores no commute destination
// (that point is private and never saved), so the catalog would silently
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
 * filters, same alert preference. The check snapshot is NOT copied —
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
