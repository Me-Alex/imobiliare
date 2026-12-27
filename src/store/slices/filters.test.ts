import { describe, expect, it } from 'vitest'
import { createStore } from 'zustand/vanilla'
import { createFiltersSlice, type FiltersSlice } from './filters'

describe('clearing a property search', () => {
  it('clears every criterion while keeping the selected presentation', () => {
    const store = createStore<FiltersSlice>()(createFiltersSlice)
    store.setState({
      searchQuery: 'terasă', selectedZone: 'Pipera', selectedType: 'HOUSE',
      priceRange: [100, 200], rooms: 3, transaction: 'RENT', featuredOnly: true,
      sort: 'priceAsc', minArea: '80', maxArea: '120', virtualTourFilter: 'with',
      viewMode: 'list', mapViewMode: true,
      mapBounds: { south: 44.45, west: 26.07, north: 44.5, east: 26.12 },
      mapRadius: { lat: 44.467, lng: 26.099, km: 2 },
    })
    store.getState().resetFilters()
    expect(store.getState()).toMatchObject({
      searchQuery: '', selectedZone: '', selectedType: '', priceRange: [0, null],
      rooms: 0, transaction: '', featuredOnly: false, sort: '', minArea: '', maxArea: '',
      virtualTourFilter: 'all', viewMode: 'list', mapViewMode: true,
      mapBounds: null, mapRadius: null,
    })
  })
})
