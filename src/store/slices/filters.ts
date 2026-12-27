import type { PropertyPriceRange } from '@/lib/property-price-range'
import { parseCatalogParams, type CatalogFilterState } from '@/lib/catalog-url'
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
  resetFilters: () => void
  setCatalogState: (state: CatalogFilterState) => void
}

function initialCatalogState(): CatalogFilterState | null {
  if (typeof window === 'undefined') return null
  if (window.location.pathname !== '/proprietati') return null
  return parseCatalogParams(new URLSearchParams(window.location.search))
}

export const createFiltersSlice: StateCreator<FiltersSlice> = (set) => {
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
  setMapViewMode: (v) => set({ mapViewMode: v }),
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
  resetFilters: () => set({
    searchQuery: '', selectedZone: '', selectedType: '', priceRange: [0, null],
    rooms: 0, transaction: '', featuredOnly: false, sort: '', minArea: '', maxArea: '',
    virtualTourFilter: 'all',
  }),
  setCatalogState: (state) => set({ ...state }),
  }
}
