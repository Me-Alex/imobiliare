import type { PropertyPriceRange } from '@/lib/property-price-range'

/**
 * URL-backed catalog state for /proprietati (Phase 1).
 *
 * Shareable Romanian query params, defaults omitted, e.g.
 * /proprietati?tranzactie=vanzare&zona=Dorobanti&tip=apartament&camere=3&pret-max=300000&vizualizare=harta
 * Parsing is tolerant: unknown/invalid values fall back to defaults and
 * the English enum values used internally are also accepted.
 */
export interface CatalogFilterState {
  searchQuery: string
  selectedZone: string
  selectedType: string
  transaction: string
  priceRange: PropertyPriceRange
  rooms: number
  minArea: string
  maxArea: string
  featuredOnly: boolean
  virtualTourFilter: 'all' | 'with' | 'without'
  sort: string
  viewMode: 'grid' | 'list'
  mapViewMode: boolean
}

export const DEFAULT_CATALOG_STATE: CatalogFilterState = {
  searchQuery: '',
  selectedZone: '',
  selectedType: '',
  transaction: '',
  priceRange: [0, null],
  rooms: 0,
  minArea: '',
  maxArea: '',
  featuredOnly: false,
  virtualTourFilter: 'all',
  sort: '',
  viewMode: 'grid',
  mapViewMode: false,
}

const TYPE_TO_PARAM: Record<string, string> = {
  APARTMENT: 'apartament',
  HOUSE: 'casa',
  VILLA: 'vila',
  LAND: 'teren',
  COMMERCIAL: 'comercial',
}
const PARAM_TO_TYPE: Record<string, string> = {
  ...Object.fromEntries(Object.entries(TYPE_TO_PARAM).map(([value, param]) => [param, value])),
  apartment: 'APARTMENT',
  house: 'HOUSE',
  villa: 'VILLA',
  land: 'LAND',
  commercial: 'COMMERCIAL',
}

const TRANSACTION_TO_PARAM: Record<string, string> = { SALE: 'vanzare', RENT: 'inchiriere' }
const PARAM_TO_TRANSACTION: Record<string, string> = {
  vanzare: 'SALE',
  inchiriere: 'RENT',
  sale: 'SALE',
  rent: 'RENT',
}

const SORT_TO_PARAM: Record<string, string> = {
  priceAsc: 'pret-crescator',
  priceDesc: 'pret-descrescator',
  areaDesc: 'suprafata',
  newest: 'cele-mai-noi',
}
const PARAM_TO_SORT: Record<string, string> = {
  ...Object.fromEntries(Object.entries(SORT_TO_PARAM).map(([value, param]) => [param, value])),
  priceasc: 'priceAsc',
  pricedesc: 'priceDesc',
  areadesc: 'areaDesc',
  newest: 'newest',
}

function parseNonNegativeInt(value: string | null): number | null {
  if (!value) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null
}

export function parseCatalogParams(params: URLSearchParams): CatalogFilterState {
  const state: CatalogFilterState = { ...DEFAULT_CATALOG_STATE, priceRange: [0, null] }

  state.searchQuery = (params.get('cautare') ?? params.get('q') ?? '').slice(0, 200)
  state.selectedZone = (params.get('zona') ?? '').slice(0, 120)
  state.selectedType = PARAM_TO_TYPE[(params.get('tip') ?? '').toLocaleLowerCase('ro-RO')] ?? ''
  state.transaction = PARAM_TO_TRANSACTION[(params.get('tranzactie') ?? '').toLocaleLowerCase('ro-RO')] ?? ''

  const priceMin = parseNonNegativeInt(params.get('pret-min'))
  const priceMax = parseNonNegativeInt(params.get('pret-max'))
  state.priceRange = [priceMin ?? 0, priceMax]

  const rooms = parseNonNegativeInt(params.get('camere'))
  state.rooms = rooms !== null && rooms <= 20 ? rooms : 0

  const minArea = parseNonNegativeInt(params.get('suprafata-min'))
  const maxArea = parseNonNegativeInt(params.get('suprafata-max'))
  state.minArea = minArea ? String(minArea) : ''
  state.maxArea = maxArea ? String(maxArea) : ''

  state.featuredOnly = params.get('populare') === '1'
  const tour = params.get('tur-virtual')
  state.virtualTourFilter = tour === 'cu' || tour === 'with' ? 'with' : tour === 'fara' || tour === 'without' ? 'without' : 'all'
  state.sort = PARAM_TO_SORT[(params.get('sortare') ?? '').toLocaleLowerCase('ro-RO')] ?? ''

  const view = params.get('vizualizare')
  if (view === 'harta' || view === 'map') {
    state.mapViewMode = true
  } else if (view === 'lista' || view === 'list') {
    state.viewMode = 'list'
  }

  return state
}

export function serializeCatalogParams(state: CatalogFilterState): URLSearchParams {
  const params = new URLSearchParams()
  if (state.searchQuery.trim()) params.set('cautare', state.searchQuery.trim())
  if (state.selectedZone) params.set('zona', state.selectedZone)
  if (state.selectedType && TYPE_TO_PARAM[state.selectedType]) params.set('tip', TYPE_TO_PARAM[state.selectedType])
  if (state.transaction && TRANSACTION_TO_PARAM[state.transaction]) params.set('tranzactie', TRANSACTION_TO_PARAM[state.transaction])
  if (state.priceRange[0] > 0) params.set('pret-min', String(state.priceRange[0]))
  if (state.priceRange[1] !== null) params.set('pret-max', String(state.priceRange[1]))
  if (state.rooms > 0) params.set('camere', String(state.rooms))
  if (state.minArea) params.set('suprafata-min', state.minArea)
  if (state.maxArea) params.set('suprafata-max', state.maxArea)
  if (state.featuredOnly) params.set('populare', '1')
  if (state.virtualTourFilter !== 'all') params.set('tur-virtual', state.virtualTourFilter === 'with' ? 'cu' : 'fara')
  if (state.sort && SORT_TO_PARAM[state.sort]) params.set('sortare', SORT_TO_PARAM[state.sort])
  if (state.mapViewMode) params.set('vizualizare', 'harta')
  else if (state.viewMode === 'list') params.set('vizualizare', 'lista')
  return params
}

export function buildCatalogUrl(state: Partial<CatalogFilterState>): string {
  const params = serializeCatalogParams({ ...DEFAULT_CATALOG_STATE, priceRange: [0, null], ...state })
  const query = params.toString()
  return query ? `/proprietati?${query}` : '/proprietati'
}

export function catalogStatesEqual(a: CatalogFilterState, b: CatalogFilterState): boolean {
  return serializeCatalogParams(a).toString() === serializeCatalogParams(b).toString()
}
