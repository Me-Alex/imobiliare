'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Bookmark, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer, PageHero } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/ui/page-state'
import { useAuth } from '@/contexts/auth-context'
import { getAllProperties } from '@/lib/api'
import { SYNC_STATE_LABELS, type ShortlistSyncState } from '@/lib/shortlist-sync'
import {
  pushSavedSearchCheck,
  pushSavedSearchDelete,
  syncSavedSearches,
} from '@/lib/shortlist-sync-client'
import { buildCatalogUrl } from '@/lib/catalog-url'
import { SavedSearchActions } from '@/components/saved-search-actions'
import {
  catalogStateFromSavedSearch,
  describeSavedSearch,
  readSavedSearches,
  SAVED_SEARCHES_UPDATED,
  savedSearchFilterError,
  updateSavedSearches,
} from '@/lib/saved-searches'
import {
  diffSavedSearchCheck,
  matchReasons,
  parseSavedSearchChecks,
  readSavedSearchChecks,
  recordSavedSearchCheck,
  SAVED_SEARCH_CHECKS_UPDATED,
  type SavedSearchCheck,
} from '@/lib/shortlist'
import type { Property, SavedSearch } from '@/lib/types'
import { formatDateRO, formatPrice } from '@/lib/utils'
import { useAppStore } from '@/store/use-app-store'

function useSavedSearches(): SavedSearch[] | null {
  const snapshot = useSyncExternalStore(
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
  return useMemo(
    () => (snapshot === null ? null : (JSON.parse(snapshot) as SavedSearch[])),
    [snapshot],
  )
}

function useSavedSearchChecks(): Record<string, SavedSearchCheck> {
  const snapshot = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(SAVED_SEARCH_CHECKS_UPDATED, onChange)
      window.addEventListener('storage', onChange)
      return () => {
        window.removeEventListener(SAVED_SEARCH_CHECKS_UPDATED, onChange)
        window.removeEventListener('storage', onChange)
      }
    },
    () => JSON.stringify(readSavedSearchChecks()),
    () => '{}',
  )
  return useMemo(() => parseSavedSearchChecks(JSON.parse(snapshot)), [snapshot])
}

export function CautariSalvatePage() {
  const navigateTo = useAppStore((state) => state.navigateTo)
  const searches = useSavedSearches()
  const checks = useSavedSearchChecks()
  const { user } = useAuth()
  const [syncState, setSyncState] = useState<ShortlistSyncState | null>(null)
  const [alertPreferencePending, setAlertPreferencePending] = useState(false)

  useEffect(() => {
    let cancelled = false
    void syncSavedSearches(user?.id ?? null).then((result) => {
      if (!cancelled) {
        setSyncState(result.state)
        setAlertPreferencePending(result.alertPreferenceMigrationPending)
      }
    })
    return () => { cancelled = true }
  }, [user?.id])
  const [catalogue, setCatalogue] = useState<Property[] | null>(null)
  const [catalogueError, setCatalogueError] = useState(false)

  useEffect(() => {
    if (!searches || searches.length === 0) return
    let cancelled = false
    getAllProperties()
      .then((properties) => {
        if (!cancelled) setCatalogue(properties)
      })
      .catch(() => {
        if (!cancelled) setCatalogueError(true)
      })
    return () => {
      cancelled = true
    }
  }, [searches])

  const openSearch = (search: SavedSearch) => {
    const error = savedSearchFilterError(search.filters)
    if (error) {
      toast.error(error)
      return
    }
    window.location.assign(buildCatalogUrl(catalogStateFromSavedSearch(search)))
  }

  const deleteSearch = (id: string) => {
    try {
      updateSavedSearches((current) => current.filter((item) => item.id !== id))
      void pushSavedSearchDelete(user?.id ?? null, id).then(setSyncState)
    } catch {
      toast.error('Căutarea nu a putut fi ștearsă.')
    }
  }

  return (
    <>
      <PageHero
        icon={Bookmark}
        title="Căutări salvate"
        description="Criteriile tale salvate. Verificarea detaliată se face la vizită, aici; fiecare căutare poate fi distribuită ca link cu filtrele ei, duplicată, redenumită și setată să alerteze doar la vizită sau și la verificarea programată."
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
          <>
            {syncState && (
              <p className="mb-4 text-sm text-muted-foreground" aria-live="polite">
                Căutări salvate: {SYNC_STATE_LABELS[syncState]}
              </p>
            )}
            {alertPreferencePending && (
              <p role="status" className="mb-4 rounded-lg border p-3 text-sm text-muted-foreground">
                Preferințele de alertă sunt salvate în acest browser deocamdată: se aplică
                verificării programate după activarea lor în baza de date. Până atunci,
                verificarea se comportă ca înainte pentru toate căutările din cont.
              </p>
            )}
            {catalogueError && (
              <p role="alert" className="mb-4 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">
                Potrivirile nu au putut fi calculate acum. Căutările salvate rămân valabile și se
                pot deschide în catalog.
              </p>
            )}
            <ul className="grid gap-4 md:grid-cols-2">
              {searches.map((search) => (
                <SavedSearchCard
                  key={search.id}
                  search={search}
                  catalogue={catalogue}
                  check={checks[search.id]}
                  onOpen={() => openSearch(search)}
                  onDelete={() => deleteSearch(search.id)}
                  userId={user?.id ?? null}
                  onSyncState={setSyncState}
                  onAlertPreferencePending={() => setAlertPreferencePending(true)}
                />
              ))}
            </ul>
          </>
        )}
      </PageContainer>
    </>
  )
}

function SavedSearchCard({
  search,
  catalogue,
  check,
  onOpen,
  onDelete,
  userId,
  onSyncState,
  onAlertPreferencePending,
}: {
  search: SavedSearch
  catalogue: Property[] | null
  check: SavedSearchCheck | undefined
  onOpen: () => void
  onDelete: () => void
  userId: string | null
  onSyncState: (state: ShortlistSyncState) => void
  onAlertPreferencePending: () => void
}) {
  const matches = useMemo(() => {
    if (!catalogue) return null
    return catalogue
      .map((property) => ({ property, result: matchReasons(property, search.filters) }))
      .filter((entry) => entry.result.matches)
  }, [catalogue, search.filters])

  const diff = useMemo(
    () => (matches ? diffSavedSearchCheck(check, matches.map((entry) => entry.property)) : null),
    [matches, check],
  )
  const demoCount = matches?.filter((entry) => entry.property.isDemo).length ?? 0

  return (
    <li className="rounded-lg border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-semibold">{search.name}</h2>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Șterge căutarea ${search.name}`}
          onClick={onDelete}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
        {describeSavedSearch(search.filters).map((label) => (
          <li key={label}>{label}</li>
        ))}
      </ul>

      <div className="mt-4 border-t pt-4" aria-live="polite">
        {matches === null ? (
          <p className="text-sm text-muted-foreground">Se calculează potrivirile din catalog…</p>
        ) : (
          <>
            <p className="text-sm tabular-nums">
              <strong>
                {matches.length} {matches.length === 1 ? 'proprietate se potrivește' : 'proprietăți se potrivesc'}
              </strong>{' '}
              acum
              {demoCount > 0 ? ` (dintre care ${demoCount} demo)` : ''}.
            </p>

            {diff && !diff.isFirstCheck && (
              <div className="mt-2 space-y-1 text-sm">
                <p className="text-muted-foreground">
                  Față de ultima verificare (
                  {check ? formatDateRO(check.lastCheckedAt) : ''}):
                </p>
                {diff.newMatches.length > 0 && (
                  <p>
                    {diff.newMatches.length}{' '}
                    {diff.newMatches.length === 1 ? 'potrivire nouă' : 'potriviri noi'}:{' '}
                    {diff.newMatches.slice(0, 3).map((p) => p.title).join('; ')}
                    {diff.newMatches.length > 3 ? '…' : ''}
                  </p>
                )}
                {diff.priceDrops.map(({ property, from, to }) => (
                  <p key={property.id} className="tabular-nums">
                    Preț scăzut la „{property.title}”: {formatPrice(from)} → {formatPrice(to)}.
                  </p>
                ))}
                {diff.removedCount > 0 && (
                  <p className="text-muted-foreground">
                    {diff.removedCount}{' '}
                    {diff.removedCount === 1
                      ? 'proprietate nu se mai potrivește'
                      : 'proprietăți nu se mai potrivesc'}
                    .
                  </p>
                )}
                {diff.newMatches.length === 0 && diff.priceDrops.length === 0 && diff.removedCount === 0 && (
                  <p className="text-muted-foreground">Nimic nou de la ultima verificare.</p>
                )}
              </div>
            )}
            {diff?.isFirstCheck && (
              <p className="mt-2 text-sm text-muted-foreground">
                Prima verificare. Salveaz-o ca să vezi data viitoare ce e nou și
                ce prețuri au scăzut.
              </p>
            )}

            {matches.length > 0 && (
              <div className="mt-3">
                <p className="eyebrow">De ce se potrivesc (primele {Math.min(3, matches.length)})</p>
                <ul className="mt-2 space-y-2 text-sm">
                  {matches.slice(0, 3).map(({ property, result }) => (
                    <li key={property.id}>
                      <a
                        href={`/proprietati/${encodeURIComponent(property.slug)}`}
                        className="font-medium hover:underline"
                      >
                        {property.title}
                      </a>
                      {property.isDemo && (
                        <span className="ml-2 inline-flex rounded-sm bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Demo
                        </span>
                      )}
                      <span className="block text-muted-foreground">
                        {result.reasons.join(' · ') || 'Fără criterii restrictive'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={onOpen}>Deschide căutarea</Button>
        {matches !== null && (
          <Button
            variant="outline"
            onClick={() => {
              const next = recordSavedSearchCheck(search.id, matches.map((entry) => entry.property))
              const savedCheck = next[search.id]
              if (savedCheck) {
                void pushSavedSearchCheck(userId, search.id, savedCheck).then((state) => {
                  onSyncState(state)
                  toast.success(
                    state === 'synced'
                      ? 'Verificarea a fost salvată în contul tău.'
                      : 'Verificarea a fost salvată în acest browser.',
                  )
                })
              }
            }}
          >
            {check ? 'Marchează ca verificat acum' : 'Salvează verificarea'}
          </Button>
        )}
      </div>
      <div className="mt-4 border-t pt-4">
        <SavedSearchActions
          search={search}
          userId={userId}
          onSyncState={onSyncState}
          onAlertPreferencePending={onAlertPreferencePending}
          showAlertPreference
        />
      </div>
    </li>
  )
}
