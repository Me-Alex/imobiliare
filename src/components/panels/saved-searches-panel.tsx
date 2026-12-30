'use client'

import { useState, useEffect, useRef } from 'react'
import { ArrowRight, Bookmark, Trash2, Undo2 } from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/auth-context'
import { pushSavedSearchDelete, syncSavedSearches } from '@/lib/shortlist-sync-client'
import { useAppStore } from '@/store/use-app-store'
import { restorePriceRange } from '@/lib/property-price-range'
import { buildCatalogUrl } from '@/lib/catalog-url'
import { catalogStateFromSavedSearch, describeSavedSearch, readSavedSearches, restoreDeletedSearches, savedSearchFilterError, SAVED_SEARCHES_UPDATED, updateSavedSearches } from '@/lib/saved-searches'
import { SavedSearchActions } from '@/components/saved-search-actions'
import { LS_KEYS } from '@/lib/constants'
import { formatRelativeTime } from '@/lib/utils'
import { toast } from 'sonner'
import type { SavedSearch } from '@/lib/types'
import {
  fillTemplate,
  localeFromDisplayPreferences,
  t,
  type Locale,
} from '@/lib/i18n'

interface SavedSearchesPanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SavedSearchesPanel({ open, onOpenChange }: SavedSearchesPanelProps) {
  const { user, profile } = useAuth()
  // Account-stored locale (Phase 38); signed out → Romanian. Criteria
  // descriptions and per-search actions remain Romanian (documented).
  const locale = localeFromDisplayPreferences(profile?.displayPreferences)
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([])
  const [removed, setRemoved] = useState<SavedSearch[]>([])
  const [error, setError] = useState('')
  const undoButton = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function reload() {
      try { setSavedSearches(readSavedSearches()); setError('') }
      catch { setError(t(locale, 'saved.readError')) }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === LS_KEYS.SAVED_SEARCHES || event.key === null) reload()
    }
    reload()
    // Sync on open (Phase 23): canonical server ids make rename and
    // alert-preference pushes hit the right account row.
    if (open && user) void syncSavedSearches(user.id)
    window.addEventListener('storage', onStorage)
    window.addEventListener(SAVED_SEARCHES_UPDATED, reload)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(SAVED_SEARCHES_UPDATED, reload)
    }
  }, [open, user, locale])

  function handleLoad(search: SavedSearch) {
    const filterError = savedSearchFilterError(search.filters)
    if (filterError) { setError(filterError); list.current?.scrollTo({ top: 0 }); return }
    const store = useAppStore.getState()
    const f = search.filters
    store.resetFilters()
    if (f.selectedType !== undefined) store.setSelectedType(f.selectedType || '')
    if (f.selectedZone !== undefined) store.setSelectedZone(f.selectedZone || '')
    store.setPriceRange(restorePriceRange(f.priceRange, f.priceRangeVersion))
    if (f.rooms !== undefined) store.setRooms(f.rooms || 0)
    if (f.transaction !== undefined) store.setTransaction(f.transaction || '')
    if (f.featuredOnly !== undefined) store.setFeaturedOnly(f.featuredOnly || false)
    if (f.sort !== undefined) store.setSort(f.sort || '')
    if (f.minArea !== undefined) store.setMinArea(f.minArea || '')
    if (f.maxArea !== undefined) store.setMaxArea(f.maxArea || '')
    if (f.searchQuery !== undefined) store.setSearchQuery(f.searchQuery || '')
    store.setVirtualTourFilter(f.virtualTourFilter ?? 'all')
    store.setMapPolygon(f.mapPolygon ?? null)
    const catalogUrl = buildCatalogUrl(catalogStateFromSavedSearch(search))
    window.history.pushState(null, '', catalogUrl)
    useAppStore.setState({ currentPage: 'proprietati' })
    window.scrollTo({ top: 0 })
    onOpenChange(false)
    toast.success(fillTemplate(locale, 'saved.filtersApplied', { name: search.name }))
  }

  function handleDelete(id?: string) {
    try {
      let deleted: SavedSearch[] = []
      updateSavedSearches(current => {
        deleted = current.filter(search => id === undefined || search.id === id)
        return current.filter(search => id !== undefined && search.id !== id)
      })
      setRemoved(previous => [...previous.filter(search => !deleted.some(item => item.id === search.id)), ...deleted])
      // Push deletions so the next sync does not resurrect them.
      for (const item of deleted) void pushSavedSearchDelete(user?.id ?? null, item.id)
      requestAnimationFrame(() => undoButton.current?.focus())
    } catch {
      setError(t(locale, 'saved.deleteError'))
      list.current?.scrollTo({ top: 0 })
    }
  }

  function handleUndo() {
    try {
      restoreDeletedSearches(removed)
      setRemoved([])
      // Re-upload restored searches that were deleted server-side.
      if (user) void syncSavedSearches(user.id)
      requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>('button[aria-label^="Vezi proprietățile"]')?.focus())
    } catch {
      setError(t(locale, 'saved.undoError'))
      list.current?.scrollTo({ top: 0 })
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex h-dvh w-full min-w-0 flex-col gap-0 p-0 sm:max-w-md" closeLabel={t(locale, 'saved.closeLabel')} closeButtonClassName="right-2 top-2 flex size-11 items-center justify-center rounded-lg">
        <SheetHeader className="shrink-0 border-b px-5 py-5 pr-14 text-left">
          <SheetTitle className="text-xl">{t(locale, 'saved.title')}</SheetTitle>
          <SheetDescription>{user ? t(locale, 'saved.syncedNote') : t(locale, 'saved.browserOnlyNote')}</SheetDescription>
        </SheetHeader>
        <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5" aria-label={t(locale, 'saved.listLabel')}>
          {error && <p role="alert" className="my-4 text-sm text-destructive">{error}</p>}
          {savedSearches.length === 0 ? (
            <div className="space-y-3 py-10">
              <Bookmark className="size-7 text-muted-foreground" aria-hidden="true" />
              <h3 className="text-lg font-semibold">{error ? t(locale, 'saved.unavailable') : t(locale, 'saved.noneSaved')}</h3>
              <p className="text-sm text-muted-foreground">{t(locale, 'saved.emptyHelp')}</p>
              <Button variant="outline" className="min-h-11" onClick={() => { useAppStore.getState().navigateTo('proprietati'); onOpenChange(false) }}>{t(locale, 'saved.browseProperties')}<ArrowRight className="size-4" /></Button>
            </div>
          ) : (
            <ul className="divide-y" aria-label={t(locale, 'saved.searchesLabel')}>
              {savedSearches.map(search => <SavedSearchItem key={search.id} search={search} locale={locale} userId={user?.id ?? null} onLoad={() => handleLoad(search)} onDelete={() => handleDelete(search.id)} />)}
            </ul>
          )}
        </div>
        {(removed.length > 0 || savedSearches.length > 0) && (
          <div className="shrink-0 space-y-2 border-t px-5 py-3">
            {removed.length > 0 && <div className="space-y-1">
              <p role="status" className="text-sm">{removed.length === 1 ? t(locale, 'saved.oneDeleted') : fillTemplate(locale, 'saved.manyDeleted', { count: removed.length })}</p>
              <Button ref={undoButton} variant="outline" className="min-h-11 w-full" onClick={handleUndo}><Undo2 className="size-4" />{t(locale, 'saved.undoDelete')}</Button>
            </div>}
            <Button variant="outline" className="min-h-11 w-full" onClick={() => { onOpenChange(false); useAppStore.getState().navigateTo('cautari-salvate') }}>{t(locale, 'saved.openMatchesPage')}</Button>
          {savedSearches.length > 0 && <Button variant="ghost" className="min-h-11 w-full text-muted-foreground hover:text-destructive" onClick={() => handleDelete()}><Trash2 className="size-4" />{fillTemplate(locale, 'saved.deleteAll', { count: savedSearches.length })}</Button>}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

function SavedSearchItem({ search, locale, userId, onLoad, onDelete }: { search: SavedSearch; locale: Locale; userId: string | null; onLoad: () => void; onDelete: () => void }) {
  return (
    <li className="py-5">
      <div className="mb-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold [overflow-wrap:anywhere]">{search.name}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{Number.isNaN(Date.parse(search.createdAt)) ? t(locale, 'saved.dateUnavailable') : formatRelativeTime(search.createdAt)}</p>
        </div>
        <Button variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground hover:text-destructive" onClick={onDelete} aria-label={fillTemplate(locale, 'saved.deleteSearchLabel', { name: search.name })}><Trash2 className="size-4" /></Button>
      </div>
      <ul className="mb-4 space-y-1 text-sm text-muted-foreground" aria-label={fillTemplate(locale, 'saved.criteriaLabel', { name: search.name })}>
        {describeSavedSearch(search.filters).map((label, index) => <li key={index} className="[overflow-wrap:anywhere]">{label}</li>)}
      </ul>
      <Button variant="outline" className="min-h-11 w-full justify-between" onClick={onLoad} aria-label={fillTemplate(locale, 'saved.viewPropertiesLabel', { name: search.name })}>{t(locale, 'saved.viewProperties')}<ArrowRight className="size-4" /></Button>
      <div className="mt-3">
        <SavedSearchActions search={search} userId={userId} />
      </div>
    </li>
  )
}
