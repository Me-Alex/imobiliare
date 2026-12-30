'use client'

import { priceRangeQuery } from '@/lib/property-price-range'

import { SearchX, Loader2, ChevronDown } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/use-app-store'
import { usePropertiesPaginated, type PropertyFilters } from '@/hooks/use-properties'
import { PropertyCard } from '@/components/property/property-card'
import type { Property } from '@/lib/types'
import {
  combinedCommuteMinutes, commuteSortModeForSort, formatCommute, isCommuteSort,
  type CommuteResult,
} from '@/lib/commute'
import { Car } from 'lucide-react'
import { listingSortFactor } from '@/lib/search-ranking'

interface PropertyGridProps {
  /** Pre-filtered properties (map/split/area search). Skips the paginated query. */
  overrideProperties?: Property[]
  /** Total before area filtering, for the results count. */
  overrideTotal?: number
  /** Narrower columns when the list shares the row with the map. */
  layout?: 'full' | 'split'
  highlightedId?: string | null
  onCardHover?: (id: string | null) => void
  commuteResults?: Map<string, CommuteResult>
  /** Second-destination times; null/undefined = no second destination. */
  commuteResults2?: Map<string, CommuteResult> | null
}

export function PropertyGrid({ overrideProperties, overrideTotal, layout = 'full', highlightedId, onCardHover, commuteResults, commuteResults2 }: PropertyGridProps = {}) {
  const {
    selectedType, selectedZone, searchQuery, priceRange, viewMode,
    rooms, transaction, featuredOnly, sort, minArea, maxArea, virtualTourFilter, resetFilters,
  } = useAppStore()

  const filters: PropertyFilters = {}
  if (selectedType) filters.type = selectedType
  if (selectedZone) filters.zone = selectedZone
  if (searchQuery) filters.search = searchQuery
  Object.assign(filters, priceRangeQuery(priceRange))
  if (rooms > 0) filters.rooms = rooms
  if (transaction) filters.transaction = transaction
  if (featuredOnly) filters.featured = true
  if (sort && !isCommuteSort(sort)) filters.sort = sort
  if (minArea) filters.minArea = Number(minArea)
  if (maxArea) filters.maxArea = Number(maxArea)
  if (virtualTourFilter !== 'all') filters.virtualTour = virtualTourFilter

  const {
    data,
    isLoading,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = usePropertiesPaginated(filters, { enabled: overrideProperties === undefined })

  // Flatten all pages (or use the pre-filtered override from map/area search)
  const properties = overrideProperties ?? data?.pages.flatMap((page) => page.properties) ?? []
  const total = overrideTotal ?? data?.pages[0]?.total ?? properties.length
  const hasResults = !isLoading && !isError && properties.length > 0

  if (isLoading && overrideProperties === undefined) {
    return (
      <div className={viewMode === 'grid'
        ? layout === 'split' ? 'grid grid-cols-1 xl:grid-cols-2 gap-6' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'
        : 'flex flex-col gap-4'
      }>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-xl border bg-card overflow-hidden">
            <Skeleton className="h-52 w-full" />
            <div className="p-4 space-y-3">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <div className="flex gap-3 pt-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 w-16" />
              </div>
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (overrideProperties === undefined && (isError || !data)) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <SearchX className="h-12 w-12 text-muted-foreground/40 mb-4" />
        <h3 className="text-lg font-semibold mb-1">Proprietățile nu s-au încărcat</h3>
        <p className="text-sm text-muted-foreground">Încearcă din nou. Filtrele tale sunt păstrate.</p>
        <Button variant="outline" className="mt-5" onClick={() => void refetch()}>
          Reîncearcă
        </Button>
      </div>
    )
  }

  if (properties.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <SearchX className="h-12 w-12 text-muted-foreground/40 mb-4" />
        <h3 className="text-lg font-semibold mb-1">Niciun rezultat</h3>
<p className="mt-2 max-w-md text-base text-muted-foreground">Încearcă o altă zonă sau un buget mai larg. Poți șterge filtrele pentru a vedea toate ofertele.</p>
        <Button className="mt-5" onClick={resetFilters}>Șterge filtrele și vezi proprietățile</Button>
      </div>
    )
  }

  return (
    <div>
      {/* Results count */}
      <div className="mb-4 flex items-center justify-between">
        <div role="status" aria-live="polite" className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{properties.length}</span>{' '}
          din <span className="font-medium text-foreground">{total}</span> proprietăți
        </div>
      </div>

      <div
        key={`${selectedType}-${selectedZone}-${searchQuery}-${sort}-${rooms}-${transaction}-${virtualTourFilter}`}
        className={`animate-rise-in ${viewMode === 'grid'
          ? layout === 'split' ? 'grid grid-cols-1 xl:grid-cols-2 gap-6' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'
          : 'flex flex-col gap-4'
        }`}
      >
        {properties.map((property, index) => (
          <div
            key={property.id}
            id={`catalog-card-${property.id}`}
            data-property-id={property.id}
            onMouseEnter={() => onCardHover?.(property.id)}
            onMouseLeave={() => onCardHover?.(null)}
            onFocus={() => onCardHover?.(property.id)}
            onBlur={() => onCardHover?.(null)}
            className={highlightedId === property.id
              ? 'rounded-lg outline-2 outline-offset-2 outline-primary transition-shadow'
              : 'rounded-lg outline-2 outline-offset-2 outline-transparent transition-shadow'}
          >
            <PropertyCard
              property={property}
              viewMode={viewMode}
              eagerImage={index === 0} priorityImage={index === 0}
            />
            {(() => {
              const sortMode = commuteSortModeForSort(sort)
              const factor = listingSortFactor(property, sort, {
                commuteMinutes: sortMode
                  ? combinedCommuteMinutes(
                      commuteResults?.get(property.id),
                      commuteResults2?.get(property.id),
                      sortMode,
                    )
                  : null,
              })
              return (
                <p className="mt-1 px-1 text-xs text-muted-foreground">
                  Poziția {index + 1} din {total} · {factor.criterion}: {factor.value}
                  {factor.notes.length > 0 ? ` · ${factor.notes.join(' · ')}` : ''}
                </p>
              )
            })()}
            {commuteResults && (() => {
              const hasSecond = commuteResults2 !== null && commuteResults2 !== undefined
              if (property.isDemo) {
                return (
                  <p className="mt-1 flex items-center gap-1 px-1 text-xs text-muted-foreground">
                    <Car className="h-3.5 w-3.5" aria-hidden />
                    Anunț Demo — fără timp de drum{hasSecond ? ' spre niciuna dintre destinații' : ''}
                  </p>
                )
              }
              if (typeof property.lat !== 'number' || typeof property.lng !== 'number') {
                return (
                  <p className="mt-1 flex items-center gap-1 px-1 text-xs text-muted-foreground">
                    <Car className="h-3.5 w-3.5" aria-hidden />
                    Fără coordonate publicate — timpul de drum nu poate fi calculat
                  </p>
                )
              }
              const legs = [
                { label: hasSecond ? 'Destinația 1' : null, result: commuteResults.get(property.id) },
                ...(hasSecond
                  ? [{ label: 'Destinația 2', result: commuteResults2.get(property.id) }]
                  : []),
              ]
              return (
                <div className="mt-1 space-y-0.5 px-1 text-xs text-muted-foreground">
                  {legs.map((leg) => {
                    const label = leg.result ? formatCommute(leg.result) : null
                    return (
                      <p key={leg.label ?? 'single'} className="flex items-center gap-1">
                        <Car className="h-3.5 w-3.5" aria-hidden />
                        {leg.label ? `${leg.label}: ` : ''}
                        {label
                          ? `${label} cu mașina (fără trafic)`
                          : 'timp de drum indisponibil pentru acest anunț (fără rută sau peste limita de calcul)'}
                      </p>
                    )
                  })}
                </div>
              )
            })()}
          </div>
        ))}
      </div>

      {/* Load More Button */}
      {overrideProperties === undefined && hasNextPage && (
        <div className="mt-8 flex justify-center">
          <div className="transition-transform active:scale-[0.98]">
            <Button
              variant="outline"
              size="lg"
              className="w-full sm:w-auto min-w-[220px] h-12 text-base gap-2"
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
            >
              {isFetchingNextPage ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Se încarcă…
                </>
              ) : (
                <>
                  Încarcă mai multe
                  <ChevronDown className="h-4 w-4" />
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* All loaded indicator */}
      {overrideProperties === undefined && !hasNextPage && hasResults && properties.length >= total && (
        <div className="mt-8 flex flex-col items-center gap-4">
          <div className="text-center text-sm text-muted-foreground">
            Toate {total} proprietățile sunt încărcate
          </div>

        </div>
      )}
    </div>
  )
}
