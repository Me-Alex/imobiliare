'use client'

import { SearchX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/use-app-store'
import { useProperties } from '@/hooks/use-properties'
import { priceRangeQuery } from '@/lib/property-price-range'
import {
  diagnoseZeroResults,
  type RescueFilterId,
  type RescueFilters,
} from '@/lib/zero-results'

/**
 * Zero-results rescue (Phase 85): explains, from the real loaded
 * catalogue, which filter most likely eliminated the results and
 * offers one-tap relaxations with exact counts (real/demo split).
 * Map-area/commute filters are not modelled by the diagnosis; when
 * they are active the limit is stated instead of hidden.
 */
export function ZeroResultsRescue({ areaOrCommuteActive = false }: { areaOrCommuteActive?: boolean }) {
  const store = useAppStore()
  const { data: catalogue, isLoading, isError } = useProperties({}, { allPages: true })

  const filters: RescueFilters = {
    ...(store.selectedZone ? { zone: store.selectedZone } : {}),
    ...(store.selectedType ? { type: store.selectedType } : {}),
    ...(store.transaction ? { transaction: store.transaction } : {}),
    ...priceRangeQuery(store.priceRange),
    ...(store.rooms > 0 ? { rooms: store.rooms } : {}),
    ...(store.minArea ? { minArea: Number(store.minArea) } : {}),
    ...(store.maxArea ? { maxArea: Number(store.maxArea) } : {}),
    ...(store.featuredOnly ? { featured: true } : {}),
    ...(store.virtualTourFilter !== 'all' ? { virtualTour: store.virtualTourFilter } : {}),
    ...(store.searchQuery ? { search: store.searchQuery } : {}),
  }

  const relax = (id: RescueFilterId) => {
    switch (id) {
      case 'zone': store.setSelectedZone(''); break
      case 'type': store.setSelectedType(''); break
      case 'transaction': store.setTransaction(''); break
      case 'price': store.setPriceRange([0, null]); break
      case 'rooms': store.setRooms(0); break
      case 'area': store.setMinArea(''); store.setMaxArea(''); break
      case 'featured': store.setFeaturedOnly(false); break
      case 'virtualTour': store.setVirtualTourFilter('all'); break
      case 'search': store.setSearchQuery(''); break
    }
  }

  const diagnosis = catalogue ? diagnoseZeroResults(catalogue, filters) : null

  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <SearchX className="h-12 w-12 text-muted-foreground/40 mb-4" aria-hidden="true" />
      <h3 className="text-lg font-semibold mb-1">Niciun rezultat</h3>
      {isLoading && (
        <p className="mt-2 max-w-md text-base text-muted-foreground">
          Verificăm în catalog care filtru elimină rezultatele…
        </p>
      )}
      {isError && (
        <p className="mt-2 max-w-md text-base text-muted-foreground">
          Nu am putut încărca catalogul pentru diagnostic. Poți șterge filtrele pentru a vedea toate ofertele.
        </p>
      )}
      {diagnosis && (
        <>
          <p className="mt-2 max-w-lg text-base text-muted-foreground">{diagnosis.explanation}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Catalog încărcat: {diagnosis.catalogueReal} anunțuri reale
            {diagnosis.catalogueDemo > 0 ? `, ${diagnosis.catalogueDemo} demo` : ''}.
            {areaOrCommuteActive
              ? ' Filtrul de zonă pe hartă / timpul de drum nu este inclus în acest diagnostic și poate elimina separat rezultate.'
              : ''}
          </p>
          {diagnosis.relaxations.length > 0 && (
            <div className="mt-5 flex max-w-lg flex-wrap justify-center gap-2">
              {diagnosis.relaxations.map((relaxation) => (
                <Button
                  key={relaxation.id}
                  variant="outline"
                  className="h-11"
                  onClick={() => relax(relaxation.id)}
                >
                  {relaxation.label}: {relaxation.count} rezultate
                  {relaxation.demoCount > 0 ? ` (${relaxation.realCount} reale, ${relaxation.demoCount} demo)` : ''}
                </Button>
              ))}
            </div>
          )}
        </>
      )}
      <Button className="mt-5" onClick={store.resetFilters}>Șterge filtrele și vezi proprietățile</Button>
    </div>
  )
}
