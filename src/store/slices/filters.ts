import type { PropertyPriceRange } from '@/lib/property-price-range'
import { parseCatalogParams, type CatalogFilterState } from '@/lib/catalog-url'
import type { MapBounds, MapPolygon, MapRadius } from '@/lib/map-area'
import { commuteSortModeForSort, type CommuteFilterMode, type CommutePoint } from '@/lib/commute'
import type { StateCreator } from 'zustand'

export interface FiltersSlice {
  searchQuery: string
  setSearchQuery: (q: string) => void
  selectedZone: string
  setSelectedZone: (z: string) => void
  selectedType: string
  setSelectedType: (t: string) => void
  priceRange: PropertyPriceRange
  setPriceRange: (range: PropertyPriceRange) => void
  viewMode: 'grid' | 'list'
  setViewMode: (mode: 'grid' | 'list') => void
  mapViewMode: boolean
  setMapViewMode: (v: boolean) => void
  splitViewMode: boolean
  setSplitViewMode: (v: boolean) => void
  mapBounds: MapBounds | null
  setMapBounds: (bounds: MapBounds | null) => void
  mapRadius: MapRadius | null
  setMapRadius: (radius: MapRadius | null) => void
  mapPolygon: MapPolygon | null
  setMapPolygon: (polygon: MapPolygon | null) => void
  commuteDestination: CommutePoint | null
  setCommuteDestination: (d: CommutePoint | null) => void
  commuteMaxMinutes: number | null
  setCommuteMaxMinutes: (m: number | null) => void
  commuteDestination2: CommutePoint | null
  setCommuteDestination2: (d: CommutePoint | null) => void
  commuteMaxMinutes2: number | null
  setCommuteMaxMinutes2: (m: number | null) => void
  commuteFilterMode: CommuteFilterMode
  setCommuteFilterMode: (mode: CommuteFilterMode) => void
  selectedPropertySlug: string | null
  setSelectedPropertySlug: (slug: string | null) => void
  rooms: number
  setRooms: (r: number) => void
  transaction: string
  setTransaction: (t: string) => void
  featuredOnly: boolean
  setFeaturedOnly: (v: boolean) => void
  sort: string
  setSort: (s: string) => void
  minArea: string
  setMinArea: (v: string) => void
  maxArea: string
  setMaxArea: (v: string) => void
  virtualTourFilter: 'all' | 'with' | 'without'
  setVirtualTourFilter: (v: 'all' | 'with' | 'without') => void
  maxPricePerRoom: number | null
  setMaxPricePerRoom: (v: number | null) => void
  maxPricePerSqm: number | null
  setMaxPricePerSqm: (v: number | null) => void
  maxTotalMonthlyCost: number | null
  setMaxTotalMonthlyCost: (v: number | null) => void
  resetFilters: () => void
  setCatalogState: (state: CatalogFilterState) => void
}

function initialCatalogState(): CatalogFilterState | null {
  if (typeof window === 'undefined') return null
  if (window.location.pathname !== '/proprietati') return null
  return parseCatalogParams(new URLSearchParams(window.location.search))
}

export const createFiltersSlice: StateCreator<FiltersSlice> = (set, get) => {
  const initial = initialCatalogState()
  return {
  searchQuery: initial?.searchQuery ?? '',
  setSearchQuery: (q) => set({ searchQuery: q }),
  selectedZone: initial?.selectedZone ?? '',
  setSelectedZone: (z) => set({ selectedZone: z }),
  selectedType: initial?.selectedType ?? '',
  setSelectedType: (t) => set({ selectedType: t }),
  priceRange: initial?.priceRange ?? [0, null],
  setPriceRange: (range) => set({ priceRange: range }),
  viewMode: initial?.viewMode ?? 'grid',
  setViewMode: (mode) => set({ viewMode: mode }),
  mapViewMode: initial?.mapViewMode ?? false,
  setMapViewMode: (v) => set(v ? { mapViewMode: true, splitViewMode: false } : { mapViewMode: false }),
  splitViewMode: initial?.splitViewMode ?? false,
  setSplitViewMode: (v) => set(v ? { splitViewMode: true, mapViewMode: false } : { splitViewMode: false }),
  mapBounds: initial?.mapBounds ?? null,
  setMapBounds: (bounds) => set({ mapBounds: bounds }),
  mapRadius: initial?.mapRadius ?? null,
  setMapRadius: (radius) => set({ mapRadius: radius }),
  mapPolygon: initial?.mapPolygon ?? null,
  setMapPolygon: (polygon) => set({ mapPolygon: polygon }),
  commuteDestination: initial?.commuteDestination ?? null,
  // Clearing destination 1 while a second is set promotes the second
  // (with its cap) instead of discarding both; combined sorts fall back
  // to the single-destination sort. Clearing with no second also clears
  // caps/mode and any commute sort, as before.
  setCommuteDestination: (d) => {
    if (d) { set({ commuteDestination: d }); return }
    const state = get()
    if (state.commuteDestination2) {
      const mode = commuteSortModeForSort(state.sort)
      set({
        commuteDestination: state.commuteDestination2,
        commuteMaxMinutes: state.commuteFilterMode === 'sum' ? null : state.commuteMaxMinutes2,
        commuteDestination2: null,
        commuteMaxMinutes2: null,
        commuteFilterMode: 'each',
        sort: mode !== null ? 'commuteAsc' : state.sort,
      })
      return
    }
    set({
      commuteDestination: null, commuteMaxMinutes: null,
      commuteDestination2: null, commuteMaxMinutes2: null, commuteFilterMode: 'each',
      sort: commuteSortModeForSort(state.sort) !== null ? '' : state.sort,
    })
  },
  commuteMaxMinutes: initial?.commuteMaxMinutes ?? null,
  setCommuteMaxMinutes: (m) => set({ commuteMaxMinutes: m }),
  commuteDestination2: initial?.commuteDestination2 ?? null,
  setCommuteDestination2: (d) => {
    if (d) { set({ commuteDestination2: d }); return }
    const state = get()
    const mode = commuteSortModeForSort(state.sort)
    set({
      commuteDestination2: null, commuteMaxMinutes2: null, commuteFilterMode: 'each',
      sort: mode !== null && mode !== 'first' ? 'commuteAsc' : state.sort,
    })
  },
  commuteMaxMinutes2: initial?.commuteMaxMinutes2 ?? null,
  setCommuteMaxMinutes2: (m) => set({ commuteMaxMinutes2: m }),
  commuteFilterMode: initial?.commuteFilterMode ?? 'each',
  // Sum mode has one total cap (commuteMaxMinutes); the per-leg second cap
  // is cleared so the URL and the panel never disagree about what applies.
  setCommuteFilterMode: (mode) => set(mode === 'sum'
    ? { commuteFilterMode: mode, commuteMaxMinutes2: null }
    : { commuteFilterMode: mode }),
  selectedPropertySlug: null,
  setSelectedPropertySlug: (slug) => set({ selectedPropertySlug: slug }),
  rooms: initial?.rooms ?? 0,
  setRooms: (r) => set({ rooms: r }),
  transaction: initial?.transaction ?? '',
  setTransaction: (t) => set({ transaction: t }),
  featuredOnly: initial?.featuredOnly ?? false,
  setFeaturedOnly: (v) => set({ featuredOnly: v }),
  sort: initial?.sort ?? '',
  setSort: (s) => set({ sort: s }),
  minArea: initial?.minArea ?? '',
  setMinArea: (v) => set({ minArea: v }),
  maxArea: initial?.maxArea ?? '',
  setMaxArea: (v) => set({ maxArea: v }),
  virtualTourFilter: initial?.virtualTourFilter ?? 'all',
  setVirtualTourFilter: (v) => set({ virtualTourFilter: v }),
  maxPricePerRoom: initial?.maxPricePerRoom ?? null,
  setMaxPricePerRoom: (v) => set({ maxPricePerRoom: v }),
  maxPricePerSqm: initial?.maxPricePerSqm ?? null,
  setMaxPricePerSqm: (v) => set({ maxPricePerSqm: v }),
  maxTotalMonthlyCost: initial?.maxTotalMonthlyCost ?? null,
  setMaxTotalMonthlyCost: (v) => set({ maxTotalMonthlyCost: v }),
  resetFilters: () => set({
    searchQuery: '', selectedZone: '', selectedType: '', priceRange: [0, null],
    rooms: 0, transaction: '', featuredOnly: false, sort: '', minArea: '', maxArea: '',
    virtualTourFilter: 'all', mapBounds: null, mapRadius: null, mapPolygon: null,
    commuteDestination: null, commuteMaxMinutes: null,
    commuteDestination2: null, commuteMaxMinutes2: null, commuteFilterMode: 'each',
    maxPricePerRoom: null, maxPricePerSqm: null, maxTotalMonthlyCost: null,
  }),
  setCatalogState: (state) => set({ ...state }),
  }
}
