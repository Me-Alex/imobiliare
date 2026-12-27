'use client'

import { useMemo, useSyncExternalStore } from 'react'
import { Bookmark, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer, PageHero } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/ui/page-state'
import { buildCatalogUrl, type CatalogFilterState } from '@/lib/catalog-url'
import { restorePriceRange } from '@/lib/property-price-range'
import { describeSavedSearch, readSavedSearches, SAVED_SEARCHES_UPDATED, savedSearchFilterError, updateSavedSearches } from '@/lib/saved-searches'
import type { SavedSearch } from '@/lib/types'
import { useAppStore } from '@/store/use-app-store'

function catalogStateFromSaved(search: SavedSearch): Partial<CatalogFilterState> {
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
  }
}

export function CautariSalvatePage() {
  const navigateTo = useAppStore((state) => state.navigateTo)
  const searchesSnapshot = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(SAVED_SEARCHES_UPDATED, onChange)
      window.addEventListener('storage', onChange)
      return () => {
        window.removeEventListener(SAVED_SEARCHES_UPDATED, onChange)
        window.removeEventListener('storage', onChange)
      }
    },
    () => {
      try { return JSON.stringify(readSavedSearches()) } catch { return '[]' }
    },
    () => null,
  )
  const searches = useMemo<SavedSearch[] | null>(
    () => (searchesSnapshot === null ? null : JSON.parse(searchesSnapshot) as SavedSearch[]),
    [searchesSnapshot],
  )

  const openSearch = (search: SavedSearch) => {
    const error = savedSearchFilterError(search.filters)
    if (error) {
      toast.error(error)
      return
    }
    // A saved search is a named catalog URL: shareable and Back-friendly.
    window.location.assign(buildCatalogUrl(catalogStateFromSaved(search)))
  }

  const deleteSearch = (id: string) => {
    try {
      updateSavedSearches((current) => current.filter((item) => item.id !== id))
    } catch {
      toast.error('Căutarea nu a putut fi ștearsă.')
    }
  }

  return (
    <>
      <PageHero
        icon={Bookmark}
        title="Căutări salvate"
        description="Criteriile salvate în acest browser. Fiecare căutare se deschide ca un link de catalog pe care îl poți distribui."
        breadcrumb={[{ label: 'Cont', page: 'dashboard' }, { label: 'Căutări salvate' }]}
      />
      <PageContainer as="section" className="py-6 sm:py-8">
        {searches === null ? (
          <PageState compact tone="loading" title="Se încarcă căutările" description="Pregătim căutările salvate." />
        ) : searches.length === 0 ? (
          <PageState
            title="Nu ai căutări salvate"
            description="Alege criteriile în catalog și folosește „Salvează căutarea”."
            action={<Button onClick={() => navigateTo('proprietati')}>Mergi la catalog</Button>}
          />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {searches.map((search) => (
              <li key={search.id} className="rounded-2xl border bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold">{search.name}</h2>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Șterge căutarea ${search.name}`}
                    onClick={() => deleteSearch(search.id)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  {describeSavedSearch(search.filters).map((label) => <li key={label}>{label}</li>)}
                </ul>
                <Button className="mt-4" onClick={() => openSearch(search)}>Deschide căutarea</Button>
              </li>
            ))}
          </ul>
        )}
      </PageContainer>
    </>
  )
}
