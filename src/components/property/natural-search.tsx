'use client'

import { useMemo, useState, useSyncExternalStore } from 'react'
import { Search, Sparkles, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DEFAULT_CATALOG_STATE, parseCatalogParams } from '@/lib/catalog-url'
import {
  naturalSearchToCatalogState, naturalSearchUrl, parseNaturalSearch,
} from '@/lib/natural-search'
import {
  clearRecentSearches, getRecentSearches, rememberRecentSearch,
  type RecentSearchEntry,
} from '@/lib/recent-searches'
import { useAppStore } from '@/store/use-app-store'

interface NaturalSearchProps {
  /** Zone names from the real catalog data source (useZones). */
  zoneNames: string[]
  /** True when the zone list is demo data; labelled, never hidden. */
  zonesAreDemo: boolean
}

/**
 * Natural-language search bar (Phase 11). Deterministic local rules —
 * explicitly not AI. Shows parsed chips, warnings and the unparsed
 * remainder before applying; applying replaces current catalog filters
 * (view mode preserved) and writes the existing catalog URL params via
 * the store + URL sync. Recent searches are browser-only (localStorage).
 */
// Browser-only recent list as an external store (localStorage), so SSR
// renders empty and the client snapshot hydrates without an effect.
let recentCache: RecentSearchEntry[] | null = null
const recentListeners = new Set<() => void>()
const EMPTY_RECENT: RecentSearchEntry[] = []
function subscribeRecent(listener: () => void): () => void {
  recentListeners.add(listener)
  return () => { recentListeners.delete(listener) }
}
function getRecentSnapshot(): RecentSearchEntry[] {
  if (recentCache === null) recentCache = getRecentSearches()
  return recentCache
}
function refreshRecent(next: RecentSearchEntry[]): void {
  recentCache = next
  recentListeners.forEach((listener) => listener())
}

export function NaturalSearch({ zoneNames, zonesAreDemo }: NaturalSearchProps) {
  const [query, setQuery] = useState('')
  const recent = useSyncExternalStore(subscribeRecent, getRecentSnapshot, () => EMPTY_RECENT)

  const result = useMemo(
    () => (query.trim() ? parseNaturalSearch(query, zoneNames) : null),
    [query, zoneNames],
  )

  const apply = (includeUnparsedAsText: boolean) => {
    if (!result) return
    const store = useAppStore.getState()
    store.setCatalogState({
      ...DEFAULT_CATALOG_STATE,
      priceRange: [0, null],
      viewMode: store.viewMode,
      mapViewMode: store.mapViewMode,
      splitViewMode: store.splitViewMode,
      ...naturalSearchToCatalogState(result, { includeUnparsedAsText }),
    })
    refreshRecent(rememberRecentSearch(query, naturalSearchUrl(result, { includeUnparsedAsText })))
  }

  const applyRecent = (entry: RecentSearchEntry) => {
    const params = new URLSearchParams(entry.url.split('?')[1] ?? '')
    useAppStore.getState().setCatalogState(parseCatalogParams(params))
    setQuery(entry.query)
  }

  return (
    <div className="mb-5 rounded-xl border bg-muted/30 p-4">
      <Label htmlFor="natural-search" className="mb-2 flex items-center gap-2">
        <Sparkles className="h-4 w-4" aria-hidden="true" />
        Descrie ce cauți, în cuvintele tale
      </Label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            id="natural-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') apply(false) }}
            placeholder="Ex.: apartament 3 camere în Floreasca, sub 200.000 euro, minim 70 mp"
            className="h-12 pl-10"
            aria-describedby="natural-search-note"
          />
        </div>
        {query && (
          <Button type="button" variant="ghost" size="icon" className="h-12 w-12"
            aria-label="Șterge căutarea descrisă" onClick={() => setQuery('')}>
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>
      <p id="natural-search-note" className="mt-2 text-xs text-muted-foreground">
        Interpretare locală, pe reguli — nu AI și nimic nu pleacă spre un server.
        Aplicarea înlocuiește filtrele curente.
        {zonesAreDemo && ' Zonele recunoscute provin din catalogul demo etichetat.'}
        {zoneNames.length === 0 && ' Lista de zone încă se încarcă; zonele din text nu sunt recunoscute încă.'}
      </p>

      {result && (
        <div className="mt-3" role="status" aria-live="polite">
          {result.chips.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label="Filtre înțelese din căutare">
              {result.chips.map((chip) => (
                <li key={`${chip.key}-${chip.sourceText}`}
                  className="rounded-full border bg-card px-3 py-1 text-sm"
                  title={`Din: „${chip.sourceText}”`}>
                  {chip.label}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nu am recunoscut niciun filtru în text. Încearcă tip, zonă, camere sau buget — de exemplu „casă de închiriat sub 1.500 euro”.
            </p>
          )}
          {result.unparsed && (
            <p className="mt-2 text-sm text-muted-foreground">
              Neinterpretat: „{result.unparsed}” — nu devine filtru decât dacă alegi căutarea ca text.
            </p>
          )}
          {result.warnings.map((warning) => (
            <p key={warning} className="mt-1 text-sm text-amber-700 dark:text-amber-400">{warning}</p>
          ))}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" className="h-11" disabled={result.chips.length === 0}
              onClick={() => apply(false)}>
              Aplică filtrele înțelese
            </Button>
            {result.unparsed && (
              <Button type="button" variant="outline" className="h-11"
                onClick={() => apply(true)}>
                Aplică + caută restul ca text
              </Button>
            )}
          </div>
        </div>
      )}

      {recent.length > 0 && (
        <div className="mt-4 border-t pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Căutări recente — doar în acest browser, nu sunt trimise pe server
            </p>
            <Button type="button" variant="ghost" size="sm" className="h-8 gap-1 text-xs"
              onClick={() => { clearRecentSearches(); refreshRecent([]) }}>
              <Trash2 className="h-3 w-3" aria-hidden="true" /> Șterge
            </Button>
          </div>
          <ul className="mt-2 flex flex-wrap gap-2">
            {recent.map((entry) => (
              <li key={`${entry.at}-${entry.query}`}>
                <button type="button" onClick={() => applyRecent(entry)}
                  className="min-h-9 rounded-full border bg-card px-3 py-1 text-sm hover:bg-accent transition-colors">
                  {entry.query}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
