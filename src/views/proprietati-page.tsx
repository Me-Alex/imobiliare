'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { priceRangeQuery } from '@/lib/property-price-range'
import { filterByMapArea } from '@/lib/map-area'

import { Loader2, MapPinOff } from 'lucide-react'
import { PageContainer, PageHero } from '@/components/layout'
import { PropertyFilters } from '@/components/property/property-filters'
import { PropertyGrid } from '@/components/property/property-grid'
import { RecentlyViewed } from '@/components/panels/recently-viewed'
import { useAppStore } from '@/store/use-app-store'
import { useProperties, type PropertyFilters as QueryPropertyFilters } from '@/hooks/use-properties'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/ui/page-state'
import { useCatalogUrlSync } from '@/hooks/use-catalog-url-sync'
import { CommutePanel, useCommuteResults } from '@/components/property/commute-panel'
import { applyCommuteMulti, commuteSortModeForSort, isCommuteSort } from '@/lib/commute'
import { emitFunnelEvent } from '@/lib/funnel-client'
import { applyDerivedFilters, derivedFilterLabels, derivedFiltersActive } from '@/lib/catalog-derived-filters'

// Leaflet + map UI load only when a map/split view is actually shown;
// the list-only catalog never downloads the map bundle.
const PropertyMapView = dynamic(
  () => import('@/components/property/property-map-view').then((module) => module.PropertyMapView),
  {
    ssr: false,
    loading: () => (
      <PageState
        compact
        tone="loading"
        icon={Loader2}
        title="Încărcăm harta"
        description="Pregătim pozițiile și detaliile ofertelor disponibile."
      />
    ),
  },
)

interface ProprietatiPageProps {
  onSaveSearch?: () => void
}

export function ProprietatiPage({ onSaveSearch }: ProprietatiPageProps) {
  useCatalogUrlSync()
  const {
    mapViewMode,
    splitViewMode,
    setMapViewMode,
    setSplitViewMode,
    mapBounds,
    setMapBounds,
    mapRadius,
    setMapRadius,
    mapPolygon,
    setMapPolygon,
    selectedType,
    selectedZone, setSelectedZone,
    searchQuery,
    priceRange,
    rooms,
    transaction,
    featuredOnly,
    sort,
    minArea,
    maxArea,
    virtualTourFilter,
    commuteDestination, setCommuteDestination,
    commuteMaxMinutes, setCommuteMaxMinutes, setSort,
    commuteDestination2, setCommuteDestination2,
    commuteMaxMinutes2, setCommuteMaxMinutes2,
    commuteFilterMode, setCommuteFilterMode,
    maxPricePerRoom, maxPricePerSqm, maxTotalMonthlyCost,
  } = useAppStore()

  const [highlightedId, setHighlightedId] = useState<string | null>(null)

  // Phase 87 funnel: a text search in the catalog, counted once per
  // distinct query per page load. The query text itself is only the
  // local dedupe key — it is never sent (consent-gated in the emitter).
  useEffect(() => {
    const query = searchQuery.trim()
    if (query.length >= 2) emitFunnelEvent('search_performed', query.toLocaleLowerCase('ro'))
  }, [searchQuery])

  const areaFilterActive = mapBounds !== null || mapRadius !== null || mapPolygon !== null
  const showMap = mapViewMode || splitViewMode
  // Map, split and area-filtered lists need every match at once so the
  // pins, the cards and the bounds/radius filter all agree.
  const derivedFilters = { maxPricePerRoom, maxPricePerSqm, maxTotalMonthlyCost }
  const derivedActive = derivedFiltersActive(derivedFilters)
  const needsAllProperties = showMap || areaFilterActive || commuteDestination !== null || derivedActive

  // Build filters for the all-properties query (non-paginated)
  const mapFilters: QueryPropertyFilters = {}
  if (selectedType) mapFilters.type = selectedType
  if (selectedZone) mapFilters.zone = selectedZone
  if (searchQuery) mapFilters.search = searchQuery
  Object.assign(mapFilters, priceRangeQuery(priceRange))
  if (rooms > 0) mapFilters.rooms = rooms
  if (transaction) mapFilters.transaction = transaction
  if (featuredOnly) mapFilters.featured = true
  if (sort && !isCommuteSort(sort)) mapFilters.sort = sort
  if (minArea) mapFilters.minArea = Number(minArea)
  if (maxArea) mapFilters.maxArea = Number(maxArea)
  if (virtualTourFilter !== 'all') mapFilters.virtualTour = virtualTourFilter

  const {
    data: allProperties,
    isLoading: mapLoading,
    isError: mapError,
    refetch: refetchMap,
  } = useProperties(mapFilters, { enabled: needsAllProperties, allPages: true })

  const areaProperties = useMemo(
    () => filterByMapArea(allProperties ?? [], mapBounds, mapRadius, mapPolygon),
    [allProperties, mapBounds, mapRadius, mapPolygon],
  )
  const commute = useCommuteResults(areaProperties, commuteDestination, commuteDestination2)
  const commuteReady = commute.status === 'ready'
  const commuteProperties = useMemo(
    () => commuteDestination && commuteReady
      ? applyCommuteMulti(areaProperties, commute.results, commute.results2, {
          maxMinutes: commuteMaxMinutes,
          maxMinutes2: commuteMaxMinutes2,
          filterMode: commuteFilterMode,
          sortMode: commuteSortModeForSort(sort),
        })
      : areaProperties,
    [areaProperties, commuteDestination, commuteReady, commute.results, commute.results2,
      commuteMaxMinutes, commuteMaxMinutes2, commuteFilterMode, sort],
  )
  // Phase 111: derived caps apply over the full matching set; listings
  // whose value is unknown are excluded and counted for the label below.
  const derived = useMemo(
    () => applyDerivedFilters(commuteProperties, derivedFilters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commuteProperties, maxPricePerRoom, maxPricePerSqm, maxTotalMonthlyCost],
  )
  const displayProperties = derived.properties

  const handlePinSelect = useCallback((id: string) => {
    setHighlightedId(id)
    const card = document.getElementById(`catalog-card-${id}`)
    if (!card) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    card.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' })
  }, [])

  const mapPanel = (className: string) => {
    if (mapLoading) {
      return (
        <PageState
          compact
          tone="loading"
          icon={Loader2}
          title="Încărcăm proprietățile pe hartă"
          description="Pregătim pozițiile și detaliile ofertelor disponibile."
        />
      )
    }
    if (mapError) {
      return (
        <PageState
          compact
          tone="error"
          icon={MapPinOff}
          title="Harta nu este disponibilă momentan"
          description="Lista de proprietăți rămâne disponibilă. Poți încerca din nou fără să pierzi filtrele selectate."
          action={(
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => void refetchMap()}>Reîncearcă</Button>
              <Button onClick={() => { setMapViewMode(false); setSplitViewMode(false) }}>Vezi lista</Button>
            </div>
          )}
        />
      )
    }
    return (
      <PropertyMapView
        properties={areaProperties}
        highlightedId={highlightedId}
        onPinHover={setHighlightedId}
        onPinSelect={handlePinSelect}
        bounds={mapBounds}
        radius={mapRadius}
        onSearchVisibleArea={setMapBounds}
        onRadiusChange={setMapRadius}
        polygon={mapPolygon}
        onPolygonChange={setMapPolygon}
        commuteDestination={commuteDestination}
        onCommuteDestinationChange={setCommuteDestination}
        commuteDestination2={commuteDestination2}
        onCommuteDestination2Change={setCommuteDestination2}
        zoneFilter={selectedZone}
        onZoneFilterChange={setSelectedZone}
        className={className}
      />
    )
  }

  const areaList = (layout: 'full' | 'split') => (
    mapLoading && !allProperties ? (
      <PageState
        compact
        tone="loading"
        icon={Loader2}
        title="Încărcăm proprietățile"
        description="Aplicăm filtrele și zona selectată pe hartă."
      />
    ) : (
      <PropertyGrid
        overrideProperties={displayProperties}
        commuteResults={commuteDestination && commuteReady ? commute.results : undefined}
        commuteResults2={commuteDestination && commuteReady ? commute.results2 : undefined}
        overrideTotal={derivedActive ? displayProperties.length : (allProperties?.length ?? areaProperties.length)}
        layout={layout}
        areaOrCommuteActive={areaFilterActive || commuteDestination !== null}
        highlightedId={highlightedId}
        onCardHover={setHighlightedId}
      />
    )
  )

  return (
    <>
      <PageHero
        variant="border"
        title="Proprietăți"
        description="Alege ce cauți, apoi explorează ofertele în listă, pe hartă sau în ambele deodată."
        breadcrumb={[{ label: 'Proprietăți' }]}
      />

      <PageContainer as="section" className="py-6 sm:py-8">
        <PropertyFilters onSaveSearch={onSaveSearch} />
        {derivedActive && (
          <p className="mt-3 text-sm text-muted-foreground" role="status">
            Filtre calculate: {derivedFilterLabels(derivedFilters).join(' · ')}.
            {derived.excludedUnknown > 0 && (
              <> {derived.excludedUnknown} {derived.excludedUnknown === 1 ? 'anunț a fost exclus' : 'anunțuri au fost excluse'} pentru că valoarea necesară nu este declarată (camere, suprafață sau costuri lunare în aceeași monedă) — nu le-am estimat.</>
            )}
            {maxTotalMonthlyCost !== null && ' Costul lunar total se aplică doar închirierilor cu costuri lunare declarate.'}
          </p>
        )}
        <div className="mt-4">
          <CommutePanel
            destination={commuteDestination}
            onDestinationChange={setCommuteDestination}
            destination2={commuteDestination2}
            onDestination2Change={setCommuteDestination2}
            maxMinutes={commuteMaxMinutes}
            onMaxMinutesChange={setCommuteMaxMinutes}
            maxMinutes2={commuteMaxMinutes2}
            onMaxMinutes2Change={setCommuteMaxMinutes2}
            filterMode={commuteFilterMode}
            onFilterModeChange={setCommuteFilterMode}
            sort={sort}
            onSortChange={setSort}
            status={commute.status}
            evaluated={commute.evaluated}
            eligible={commute.eligible}
            total={areaProperties.length}
          />
        </div>
        <div className="mt-6">
          {splitViewMode ? (
            <div key="split" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(400px,44%)]">
              <div className="min-w-0">{areaList('split')}</div>
              <div>
                <div className="lg:sticky lg:top-24">
                  {mapPanel('h-80 sm:h-96 lg:h-[calc(100vh-9rem)]')}
                </div>
              </div>
            </div>
          ) : mapViewMode ? (
            <div key="map" className="space-y-8">
              {mapPanel('h-[420px] sm:h-[560px]')}
              {areaList('full')}
            </div>
          ) : areaFilterActive || commuteDestination || derivedActive ? (
            <div key="area-list">{areaList('full')}</div>
          ) : (
            <div key="grid">
              <PropertyGrid highlightedId={highlightedId} onCardHover={setHighlightedId} />
            </div>
          )}
        </div>
      </PageContainer>
      <RecentlyViewed />
    </>
  )
}
