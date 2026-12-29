import type { PropertyPriceRange } from '@/lib/property-price-range'
import {
  isValidCommutePoint, normalizeCommutePoint, parseDestinationParam,
  parseMaxMinutesParam, serializeDestinationParam, type CommutePoint,
} from '@/lib/commute'
import {
  isValidBounds,
  isValidRadius,
  normalizeBounds,
  normalizeRadius,
  isValidPolygon,
  parsePolygonParam,
  serializePolygonParam,
  type MapBounds,
  type MapPolygon,
  type MapRadius,
} from '@/lib/map-area'

/**
 * URL-backed catalog state for /proprietati (Phase 1).
 *
 * Shareable Romanian query params, defaults omitted, e.g.
 * /proprietati?tranzactie=vanzare&zona=Dorobanti&tip=apartament&camere=3&pret-max=300000&vizualizare=impartit
 * Area search (Phase 3): zona-vizibila=sud,vest,nord,est and raza=lat,lng,km.
 * Drawn polygon (Phase 6): poligon=lat,lng;lat,lng;... (3-24 vertices).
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
  /** Split list + sticky map (vizualizare=impartit). Mutually exclusive with mapViewMode. */
  splitViewMode: boolean
  /** "Caută în zona vizibilă" bounds (zona-vizibila=sud,vest,nord,est). */
  mapBounds: MapBounds | null
  /** Radius area search (raza=lat,lng,km). */
  mapRadius: MapRadius | null
  /** Drawn polygon area search (poligon=lat,lng;...). */
  mapPolygon: MapPolygon | null
  /** Commute destination (destinatie=lat,lng), driving only. */
  commuteDestination: CommutePoint | null
  /** Max driving minutes (timp-max=5..180); needs destination. */
  commuteMaxMinutes: number | null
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
  splitViewMode: false,
  mapBounds: null,
  mapRadius: null,
  mapPolygon: null,
  commuteDestination: null,
  commuteMaxMinutes: null,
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
  commuteAsc: 'timp-drum',
}
const PARAM_TO_SORT: Record<string, string> = {
  ...Object.fromEntries(Object.entries(SORT_TO_PARAM).map(([value, param]) => [param, value])),
  priceasc: 'priceAsc',
  pricedesc: 'priceDesc',
  areadesc: 'areaDesc',
  newest: 'newest',
}

function parseCoordinateList(value: string | null, count: number): number[] | null {
  if (!value) return null
  const parts = value.split(',').map((part) => Number(part.trim()))
  if (parts.length !== count || parts.some((part) => !Number.isFinite(part))) return null
  return parts
}

function parseMapBounds(value: string | null): MapBounds | null {
  const parts = parseCoordinateList(value, 4)
  if (!parts) return null
  const [south, west, north, east] = parts
  if (south === undefined || west === undefined || north === undefined || east === undefined) return null
  const bounds: MapBounds = { south, west, north, east }
  return isValidBounds(bounds) ? normalizeBounds(bounds) : null
}

function parseMapRadius(value: string | null): MapRadius | null {
  const parts = parseCoordinateList(value, 3)
  if (!parts) return null
  const [lat, lng, km] = parts
  if (lat === undefined || lng === undefined || km === undefined) return null
  const radius: MapRadius = { lat, lng, km }
  return isValidRadius(radius) ? normalizeRadius(radius) : null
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
  } else if (view === 'impartit' || view === 'împărțit' || view === 'split') {
    state.splitViewMode = true
  } else if (view === 'lista' || view === 'list') {
    state.viewMode = 'list'
  }

  state.mapBounds = parseMapBounds(params.get('zona-vizibila'))
  state.mapRadius = parseMapRadius(params.get('raza'))
  state.mapPolygon = parsePolygonParam(params.get('poligon'))
  state.commuteDestination = parseDestinationParam(params.get('destinatie'))
  state.commuteMaxMinutes = state.commuteDestination ? parseMaxMinutesParam(params.get('timp-max')) : null
  if (state.sort === 'commuteAsc' && !state.commuteDestination) state.sort = ''

  return state
}

export function serializeCatalogParams(state: CatalogFilterState): URLSearchParams {
  const params = new URLSearchParams()
  if (state.searchQuery.trim()) params.set('cautare', state.searchQuery.trim())
  if (state.selectedZone) params.set('zona', state.selectedZone)
  const typeParam = state.selectedType ? TYPE_TO_PARAM[state.selectedType] : undefined
  if (typeParam) params.set('tip', typeParam)
  const transactionParam = state.transaction ? TRANSACTION_TO_PARAM[state.transaction] : undefined
  if (transactionParam) params.set('tranzactie', transactionParam)
  if (state.priceRange[0] > 0) params.set('pret-min', String(state.priceRange[0]))
  if (state.priceRange[1] !== null) params.set('pret-max', String(state.priceRange[1]))
  if (state.rooms > 0) params.set('camere', String(state.rooms))
  if (state.minArea) params.set('suprafata-min', state.minArea)
  if (state.maxArea) params.set('suprafata-max', state.maxArea)
  if (state.featuredOnly) params.set('populare', '1')
  if (state.virtualTourFilter !== 'all') params.set('tur-virtual', state.virtualTourFilter === 'with' ? 'cu' : 'fara')
  const sortParam = state.sort && (state.sort !== 'commuteAsc' || isValidCommutePoint(state.commuteDestination)) ? SORT_TO_PARAM[state.sort] : undefined
  if (sortParam) params.set('sortare', sortParam)
  if (state.splitViewMode) params.set('vizualizare', 'impartit')
  else if (state.mapViewMode) params.set('vizualizare', 'harta')
  else if (state.viewMode === 'list') params.set('vizualizare', 'lista')
  if (isValidBounds(state.mapBounds)) {
    const b = normalizeBounds(state.mapBounds)
    params.set('zona-vizibila', `${b.south},${b.west},${b.north},${b.east}`)
  }
  if (isValidRadius(state.mapRadius)) {
    const r = normalizeRadius(state.mapRadius)
    params.set('raza', `${r.lat},${r.lng},${r.km}`)
  }
  if (isValidPolygon(state.mapPolygon)) {
    params.set('poligon', serializePolygonParam(state.mapPolygon))
  }
  if (isValidCommutePoint(state.commuteDestination)) {
    params.set('destinatie', serializeDestinationParam(normalizeCommutePoint(state.commuteDestination)))
    if (state.commuteMaxMinutes !== null) params.set('timp-max', String(state.commuteMaxMinutes))
  }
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
