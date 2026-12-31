/**
 * Zero-results rescue + saved-search health (Phase 85).
 *
 * Inventory: the catalog empty state said only "Niciun rezultat —
 * încearcă o altă zonă sau un buget mai larg" with a reset button,
 * guessing at the cause. Saved searches showed match counts but no
 * diagnosis when a search matched nothing.
 *
 * This module computes, from the real catalogue actually loaded, how
 * many listings each single-filter relaxation would return, using the
 * same matching semantics as GET /api/properties (aliases, rooms >=,
 * price/area bounds, featured, virtual tour, text over
 * title/description/address/zone). Counts are exact for the loaded
 * catalogue and split real/demo — demo matches are labelled, never
 * presented as real inventory. Map-area/commute filters are not
 * modelled here (they need geometry/routing); the UI states that
 * limit when they are active instead of silently ignoring them.
 */

import type { Property } from './types'
import { catalogStateFromSavedSearch } from './saved-searches'
import { priceRangeQuery } from './property-price-range'
import type { SavedSearch } from './types'

export interface RescueFilters {
  zone?: string
  type?: string
  transaction?: string
  minPrice?: number
  maxPrice?: number
  rooms?: number
  minArea?: number
  maxArea?: number
  featured?: boolean
  virtualTour?: 'with' | 'without'
  search?: string
}

export type RescueFilterId =
  | 'zone' | 'type' | 'transaction' | 'price' | 'rooms'
  | 'area' | 'featured' | 'virtualTour' | 'search'

export interface Relaxation {
  id: RescueFilterId
  /** What removing this filter does, in Romanian. */
  label: string
  /** Listings matching all other filters (real + demo). */
  count: number
  realCount: number
  demoCount: number
}

export interface ZeroResultsDiagnosis {
  catalogueTotal: number
  catalogueReal: number
  catalogueDemo: number
  /** Matches with all filters applied (expected 0 in the empty state). */
  matching: number
  matchingReal: number
  /** Single-filter relaxations, best first; only count > matching. */
  relaxations: Relaxation[]
  /** The single filter whose removal recovers the most, if any. */
  likelyCulprit: Relaxation | null
  /** Honest state when no relaxation can help. */
  explanation: string
}

const TYPE_ALIASES: Record<string, string> = {
  APARTAMENT: 'APARTMENT', APARTMENT: 'APARTMENT',
  CASA: 'HOUSE', HOUSE: 'HOUSE',
  VILA: 'VILLA', VILLA: 'VILLA',
  TEREN: 'LAND', LAND: 'LAND',
  COMERCIAL: 'COMMERCIAL', 'SPATIU COMERCIAL': 'COMMERCIAL', COMMERCIAL: 'COMMERCIAL',
}
const TRANSACTION_ALIASES: Record<string, string> = {
  VANZARE: 'SALE', SALE: 'SALE', INCHIRIERE: 'RENT', RENT: 'RENT',
}

function comparable(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase()
}

function matchesExcept(
  property: Property,
  filters: RescueFilters,
  except: RescueFilterId | null,
): boolean {
  if (property.status !== 'PUBLISHED') return false
  if (except !== 'type' && filters.type) {
    const wanted = TYPE_ALIASES[comparable(filters.type)] ?? comparable(filters.type)
    const actual = TYPE_ALIASES[comparable(property.type)] ?? comparable(property.type)
    if (actual !== wanted) return false
  }
  if (except !== 'zone' && filters.zone
    && comparable(property.zone) !== comparable(filters.zone)) return false
  if (except !== 'transaction' && filters.transaction) {
    const wanted = TRANSACTION_ALIASES[comparable(filters.transaction)] ?? comparable(filters.transaction)
    const actual = TRANSACTION_ALIASES[comparable(property.transaction)] ?? comparable(property.transaction)
    if (actual !== wanted) return false
  }
  if (except !== 'featured' && filters.featured && !property.featured) return false
  if (except !== 'price') {
    if (filters.minPrice !== undefined && property.price < filters.minPrice) return false
    if (filters.maxPrice !== undefined && property.price > filters.maxPrice) return false
  }
  if (except !== 'rooms' && filters.rooms !== undefined && property.rooms < filters.rooms) return false
  if (except !== 'area') {
    if (filters.minArea !== undefined && property.areaSqm < filters.minArea) return false
    if (filters.maxArea !== undefined && property.areaSqm > filters.maxArea) return false
  }
  if (except !== 'virtualTour' && filters.virtualTour === 'with' && !property.virtualTour) return false
  if (except !== 'virtualTour' && filters.virtualTour === 'without' && property.virtualTour) return false
  if (except !== 'search' && filters.search) {
    const query = comparable(filters.search)
    const haystacks = [property.title, property.description, property.address, property.zone]
    if (!haystacks.some((value) => comparable(value ?? '').includes(query))) return false
  }
  return true
}

function activeRelaxations(filters: RescueFilters): { id: RescueFilterId; label: string }[] {
  const active: { id: RescueFilterId; label: string }[] = []
  if (filters.zone) active.push({ id: 'zone', label: `Fără zona „${filters.zone}”` })
  if (filters.type) active.push({ id: 'type', label: 'Fără filtrul de tip' })
  if (filters.transaction) active.push({ id: 'transaction', label: 'Fără filtrul vânzare/închiriere' })
  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    active.push({ id: 'price', label: 'Fără limitele de preț' })
  }
  if (filters.rooms !== undefined && filters.rooms > 0) {
    active.push({ id: 'rooms', label: `Fără minimum ${filters.rooms} camere` })
  }
  if (filters.minArea !== undefined || filters.maxArea !== undefined) {
    active.push({ id: 'area', label: 'Fără limitele de suprafață' })
  }
  if (filters.featured) active.push({ id: 'featured', label: 'Fără „doar evidențiate”' })
  if (filters.virtualTour) active.push({ id: 'virtualTour', label: 'Fără filtrul de tur virtual' })
  if (filters.search) active.push({ id: 'search', label: `Fără căutarea „${filters.search}”` })
  return active
}

export function diagnoseZeroResults(
  catalogue: readonly Property[],
  filters: RescueFilters,
): ZeroResultsDiagnosis {
  const published = catalogue.filter((property) => property.status === 'PUBLISHED')
  const catalogueDemo = published.filter((property) => property.isDemo).length
  const matchingList = published.filter((property) => matchesExcept(property, filters, null))
  const matching = matchingList.length
  const matchingReal = matchingList.filter((property) => !property.isDemo).length

  const relaxations: Relaxation[] = activeRelaxations(filters)
    .map(({ id, label }) => {
      const recovered = published.filter((property) => matchesExcept(property, filters, id))
      const demoCount = recovered.filter((property) => property.isDemo).length
      return {
        id,
        label,
        count: recovered.length,
        realCount: recovered.length - demoCount,
        demoCount,
      }
    })
    .filter((relaxation) => relaxation.count > matching)
    .sort((a, b) => b.realCount - a.realCount || b.count - a.count || a.id.localeCompare(b.id))

  const likelyCulprit = relaxations[0] ?? null
  let explanation: string
  if (published.length === 0) {
    explanation = 'Catalogul nu are niciun anunț publicat momentan; niciun filtru nu este de vină.'
  } else if (catalogueDemo === published.length) {
    explanation = 'Catalogul conține doar anunțuri demonstrative momentan; rezultatele de mai jos sunt demo, nu inventar real.'
  } else if (matching > 0) {
    explanation = `Filtrele curente au ${matching} rezultate în catalogul încărcat.`
  } else if (likelyCulprit) {
    explanation = `Cel mai probabil filtrul care elimină rezultatele este cel de mai jos: ${likelyCulprit.label.toLowerCase()} ar apărea ${likelyCulprit.count} anunțuri (${likelyCulprit.realCount} reale${likelyCulprit.demoCount > 0 ? `, ${likelyCulprit.demoCount} demo` : ''}).`
  } else if (activeRelaxations(filters).length === 0) {
    explanation = 'Nu ai filtre active, dar catalogul încărcat nu are rezultate publicate pentru această vedere.'
  } else {
    explanation = 'Niciun filtru singur nu elimină toate rezultatele: combinația lor este prea îngustă pentru catalogul actual. Șterge filtrele sau relaxează mai multe deodată.'
  }

  return {
    catalogueTotal: published.length,
    catalogueReal: published.length - catalogueDemo,
    catalogueDemo,
    matching,
    matchingReal,
    relaxations,
    likelyCulprit,
    explanation,
  }
}

/** Rescue filters for a saved search, via the one catalog mapping. */
export function rescueFiltersFromSavedSearch(
  search: Pick<SavedSearch, 'filters'>,
): RescueFilters {
  const state = catalogStateFromSavedSearch(search)
  const price = state.priceRange ? priceRangeQuery(state.priceRange) : {}
  return {
    ...(state.selectedZone ? { zone: state.selectedZone } : {}),
    ...(state.selectedType ? { type: state.selectedType } : {}),
    ...(state.transaction ? { transaction: state.transaction } : {}),
    ...price,
    ...(state.rooms ? { rooms: state.rooms } : {}),
    ...(state.minArea ? { minArea: Number(state.minArea) } : {}),
    ...(state.maxArea ? { maxArea: Number(state.maxArea) } : {}),
    ...(state.featuredOnly ? { featured: true } : {}),
    ...(state.virtualTourFilter && state.virtualTourFilter !== 'all'
      ? { virtualTour: state.virtualTourFilter }
      : {}),
    ...(state.searchQuery ? { search: state.searchQuery } : {}),
  }
}

export type SavedSearchHealthState = 'healthy' | 'few' | 'zero' | 'demo-only' | 'unknown'

export interface SavedSearchHealth {
  state: SavedSearchHealthState
  matchingReal: number
  matchingDemo: number
  diagnosis: ZeroResultsDiagnosis | null
  label: string
}

/** Health of one saved search against the loaded catalogue. */
export function diagnoseSavedSearchHealth(
  catalogue: readonly Property[] | null,
  search: Pick<SavedSearch, 'filters'>,
): SavedSearchHealth {
  if (!catalogue) {
    return {
      state: 'unknown', matchingReal: 0, matchingDemo: 0, diagnosis: null,
      label: 'Catalogul nu este încărcat; sănătatea căutării nu poate fi calculată.',
    }
  }
  const diagnosis = diagnoseZeroResults(catalogue, rescueFiltersFromSavedSearch(search))
  const matchingDemo = diagnosis.matching - diagnosis.matchingReal
  if (diagnosis.matchingReal >= 3) {
    return {
      state: 'healthy', matchingReal: diagnosis.matchingReal, matchingDemo, diagnosis,
      label: `${diagnosis.matchingReal} anunțuri reale corespund acum.`,
    }
  }
  if (diagnosis.matchingReal > 0) {
    return {
      state: 'few', matchingReal: diagnosis.matchingReal, matchingDemo, diagnosis,
      label: `Doar ${diagnosis.matchingReal} ${diagnosis.matchingReal === 1 ? 'anunț real corespunde' : 'anunțuri reale corespund'} acum; căutarea este îngustă.`,
    }
  }
  if (matchingDemo > 0) {
    return {
      state: 'demo-only', matchingReal: 0, matchingDemo, diagnosis,
      label: `Niciun anunț real nu corespunde acum (doar ${matchingDemo} demo). ${diagnosis.explanation}`,
    }
  }
  return {
    state: 'zero', matchingReal: 0, matchingDemo: 0, diagnosis,
    label: `Niciun anunț nu corespunde acum. ${diagnosis.explanation}`,
  }
}
