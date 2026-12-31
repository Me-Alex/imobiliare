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
  pushSavedSearchAlertPreferencesBulk,
  pushSavedSearchCheck,
  pushSavedSearchDelete,
  pushSavedSearchOrganizationsBulk,
  syncSavedSearches,
  type BulkPushItemResult,
} from '@/lib/shortlist-sync-client'
import { buildCatalogUrl } from '@/lib/catalog-url'
import { SavedSearchActions } from '@/components/saved-search-actions'
import {
  ALERT_PREFERENCE_OPTIONS,
  BULK_ITEM_OUTCOME_LABELS,
  bulkSetSavedSearchAlertPreference,
  bulkSetSavedSearchOrganization,
  catalogStateFromSavedSearch,
  describeSavedSearch,
  filterSavedSearchesByOrganization,
  normalizeAlertPreference,
  normalizeSavedSearchFolder,
  parseSavedSearchTagsInput,
  readSavedSearches,
  SAVED_SEARCHES_UPDATED,
  savedSearchFilterError,
  savedSearchFolderError,
  savedSearchFolders,
  savedSearchTags,
  summarizeBulkItemReports,
  updateSavedSearches,
  type BulkItemOutcome,
  type BulkItemReport,
  type BulkSavedSearchResult,
} from '@/lib/saved-searches'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  diffSavedSearchCheck,
  matchReasons,
  parseSavedSearchChecks,
  readSavedSearchChecks,
  recordSavedSearchCheck,
  SAVED_SEARCH_CHECKS_UPDATED,
  type SavedSearchCheck,
} from '@/lib/shortlist'
import type { Property, SavedSearch, SavedSearchAlertPreference } from '@/lib/types'
import { formatDateRO, formatPrice } from '@/lib/utils'
import { diagnoseSavedSearchHealth } from '@/lib/zero-results'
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
  const [organizationPending, setOrganizationPending] = useState(false)
  const [folderFilter, setFolderFilter] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkReports, setBulkReports] = useState<BulkItemReport[]>([])
  const [bulkFolder, setBulkFolder] = useState('')
  const [bulkTags, setBulkTags] = useState('')
  const [bulkError, setBulkError] = useState('')

  useEffect(() => {
    let cancelled = false
    void syncSavedSearches(user?.id ?? null).then((result) => {
      if (!cancelled) {
        setSyncState(result.state)
        setAlertPreferencePending(result.alertPreferenceMigrationPending)
        setOrganizationPending(result.organizationMigrationPending)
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

  const facets = useMemo(() => savedSearchFolders(searches ?? []), [searches])
  const tagFacets = useMemo(() => savedSearchTags(searches ?? []), [searches])
  const visibleSearches = useMemo(
    () =>
      filterSavedSearchesByOrganization(searches ?? [], {
        ...(folderFilter === 'unfiled'
          ? { folder: null }
          : folderFilter.startsWith('folder:')
            ? { folder: folderFilter.slice('folder:'.length) }
            : {}),
        ...(tagFilter ? { tag: tagFilter } : {}),
      }),
    [searches, folderFilter, tagFilter],
  )

  const toggleSelected = (id: string) =>
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )

  /**
   * Turn per-item push states into user-facing outcomes. 'local-only'
   * with an account means no server row yet: one sync uploads the
   * searches with their new values, and only its real result decides
   * whether those items count as synced, pending or failed.
   */
  const resolveBulkOutcomes = async (
    pushResults: BulkPushItemResult[],
    pendingKind: 'alert' | 'organization',
  ): Promise<Map<string, BulkItemOutcome>> => {
    const outcomes = new Map<string, BulkItemOutcome>()
    const needsSync: string[] = []
    for (const result of pushResults) {
      if (result.state === 'synced') outcomes.set(result.id, 'synced')
      else if (result.state === 'migration-pending') {
        outcomes.set(result.id, 'migration-pending')
        if (pendingKind === 'alert') setAlertPreferencePending(true)
        else setOrganizationPending(true)
      } else if (result.state === 'signed-out') outcomes.set(result.id, 'browser-only')
      else if (result.state === 'local-only') {
        if (user?.id) needsSync.push(result.id)
        else outcomes.set(result.id, 'browser-only')
      } else outcomes.set(result.id, 'sync-error')
    }
    if (needsSync.length > 0 && user?.id) {
      const sync = await syncSavedSearches(user.id)
      setSyncState(sync.state)
      if (sync.alertPreferenceMigrationPending) setAlertPreferencePending(true)
      if (sync.organizationMigrationPending) setOrganizationPending(true)
      const pending =
        pendingKind === 'alert'
          ? sync.alertPreferenceMigrationPending
          : sync.organizationMigrationPending
      for (const id of needsSync) {
        outcomes.set(
          id,
          sync.state === 'synced'
            ? pending
              ? 'migration-pending'
              : 'synced'
            : sync.state === 'local-only' || sync.state === 'signed-out'
              ? 'browser-only'
              : 'sync-error',
        )
      }
    }
    return outcomes
  }

  const finishBulk = async (
    local: BulkSavedSearchResult,
    pushResults: BulkPushItemResult[],
    pendingKind: 'alert' | 'organization',
  ) => {
    const outcomes = await resolveBulkOutcomes(pushResults, pendingKind)
    const nameById = new Map((searches ?? []).map((search) => [search.id, search.name]))
    const reports: BulkItemReport[] = selectedIds.map((id) => ({
      id,
      name: nameById.get(id) ?? 'Căutare negăsită',
      outcome: local.missingIds.includes(id)
        ? 'missing'
        : local.unchangedIds.includes(id)
          ? 'unchanged'
          : (outcomes.get(id) ?? 'sync-error'),
    }))
    setBulkReports(reports)
    const summary = summarizeBulkItemReports(reports)
    if (reports.every((report) => report.outcome === 'synced' || report.outcome === 'unchanged')) {
      toast.success(summary)
    } else {
      toast.warning(summary)
    }
  }

  const bulkAlert = async (preference: SavedSearchAlertPreference) => {
    if (bulkBusy || selectedIds.length === 0) return
    setBulkBusy(true)
    setBulkError('')
    try {
      let local: BulkSavedSearchResult | null = null
      updateSavedSearches((current) => {
        local = bulkSetSavedSearchAlertPreference(current, selectedIds, preference)
        return local.list
      })
      if (!local) throw new Error('bulk local apply failed')
      const applied: BulkSavedSearchResult = local
      const pushResults = await pushSavedSearchAlertPreferencesBulk(
        user?.id ?? null,
        applied.changedIds.map((id) => ({ id, preference })),
      )
      await finishBulk(applied, pushResults, 'alert')
    } catch {
      toast.error('Acțiunea în bloc nu a putut fi salvată în acest browser. Nicio căutare nu a fost raportată ca actualizată.')
    } finally {
      setBulkBusy(false)
    }
  }

  const bulkOrganization = async () => {
    if (bulkBusy || selectedIds.length === 0) return
    const parsed = parseSavedSearchTagsInput(bulkTags)
    const error = savedSearchFolderError(bulkFolder) ?? parsed.error
    if (error) {
      setBulkError(error)
      return
    }
    setBulkBusy(true)
    setBulkError('')
    try {
      const organization = {
        ...(normalizeSavedSearchFolder(bulkFolder)
          ? { folder: normalizeSavedSearchFolder(bulkFolder) }
          : {}),
        tags: parsed.tags,
      }
      let local: BulkSavedSearchResult | null = null
      updateSavedSearches((current) => {
        local = bulkSetSavedSearchOrganization(current, selectedIds, organization)
        return local.list
      })
      if (!local) throw new Error('bulk local apply failed')
      const applied: BulkSavedSearchResult = local
      const pushResults = await pushSavedSearchOrganizationsBulk(
        user?.id ?? null,
        applied.changedIds.map((id) => ({ id, organization })),
      )
      await finishBulk(applied, pushResults, 'organization')
    } catch {
      toast.error('Organizarea în bloc nu a putut fi salvată în acest browser. Nicio căutare nu a fost raportată ca actualizată.')
    } finally {
      setBulkBusy(false)
    }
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
        description="Criteriile tale salvate, organizate în dosare și cu etichete private. Verificarea detaliată se face la vizită, aici; fiecare căutare poate fi distribuită ca link cu filtrele ei, duplicată, redenumită și setată — individual sau în bloc — să alerteze doar la vizită sau și la verificarea programată."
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
            {organizationPending && (
              <p role="status" className="mb-4 rounded-lg border p-3 text-sm text-muted-foreground">
                Dosarele și etichetele sunt salvate în acest browser deocamdată: se sincronizează
                în cont după activarea lor în baza de date. Până atunci nu le regăsești pe alte
                dispozitive.
              </p>
            )}
            <div className="mb-4 grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="saved-folder-filter">Filtrează după dosar</Label>
                <select
                  id="saved-folder-filter"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  value={folderFilter}
                  onChange={(event) => setFolderFilter(event.target.value)}
                >
                  <option value="">Toate dosarele ({searches.length})</option>
                  <option value="unfiled">Fără dosar ({facets.unfiledCount})</option>
                  {facets.folders.map((facet) => (
                    <option key={facet.value} value={`folder:${facet.value}`}>
                      {facet.value} ({facet.count})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="saved-tag-filter">Filtrează după etichetă</Label>
                <select
                  id="saved-tag-filter"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  value={tagFilter}
                  onChange={(event) => setTagFilter(event.target.value)}
                >
                  <option value="">Toate etichetele</option>
                  {tagFacets.map((facet) => (
                    <option key={facet.value} value={facet.value}>
                      #{facet.value} ({facet.count})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setSelectedIds(visibleSearches.map((search) => search.id))}
                >
                  Selectează căutările afișate ({visibleSearches.length})
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-11"
                  disabled={selectedIds.length === 0}
                  onClick={() => setSelectedIds([])}
                >
                  Deselectează tot
                </Button>
                <span className="text-sm text-muted-foreground" aria-live="polite">
                  {selectedIds.length}{' '}
                  {selectedIds.length === 1 ? 'căutare selectată' : 'căutări selectate'} pentru
                  acțiuni în bloc
                </span>
              </div>
            </div>
            {selectedIds.length > 0 && (
              <div className="mb-4 space-y-3 rounded-lg border p-4">
                <h2 className="font-semibold">Acțiuni în bloc pentru căutările selectate</h2>
                <div className="space-y-2">
                  <p className="text-sm font-medium">Mod de alertă pentru toate cele selectate</p>
                  <div className="flex flex-wrap gap-2">
                    {ALERT_PREFERENCE_OPTIONS.map((option) => (
                      <Button
                        key={option.value}
                        variant="outline"
                        className="min-h-11"
                        disabled={bulkBusy}
                        onClick={() => void bulkAlert(option.value)}
                      >
                        Setează: {option.label}
                      </Button>
                    ))}
                  </div>
                  {ALERT_PREFERENCE_OPTIONS.map((option) => (
                    <p key={option.value} className="text-xs text-muted-foreground">
                      <strong>{option.label}:</strong> {option.description}
                    </p>
                  ))}
                  <p className="text-xs text-muted-foreground">
                    Rezultatul se raportează pentru fiecare căutare în parte: salvat în cont, doar
                    în browser, în așteptarea activării sau eșuat. Nu promitem livrare la o
                    anumită oră sau zi.
                  </p>
                </div>
                <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="bulk-folder">Dosar pentru cele selectate (gol = fără dosar)</Label>
                    <Input
                      id="bulk-folder"
                      className="min-h-11"
                      value={bulkFolder}
                      placeholder="Ex.: Investiții"
                      onChange={(event) => {
                        setBulkFolder(event.target.value)
                        setBulkError('')
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="bulk-tags">
                      Etichete pentru cele selectate (înlocuiesc etichetele actuale)
                    </Label>
                    <Input
                      id="bulk-tags"
                      className="min-h-11"
                      value={bulkTags}
                      placeholder="Ex.: urgent, cu curte"
                      aria-invalid={!!bulkError}
                      aria-describedby={bulkError ? 'bulk-org-error' : undefined}
                      onChange={(event) => {
                        setBulkTags(event.target.value)
                        setBulkError('')
                      }}
                    />
                  </div>
                </div>
                {bulkError && (
                  <p id="bulk-org-error" role="alert" className="text-sm text-destructive">
                    {bulkError}
                  </p>
                )}
                <Button
                  variant="outline"
                  className="min-h-11"
                  disabled={bulkBusy}
                  onClick={() => void bulkOrganization()}
                >
                  {bulkBusy ? 'Se aplică…' : 'Aplică dosarul și etichetele în bloc'}
                </Button>
              </div>
            )}
            {bulkReports.length > 0 && (
              <div className="mb-4 rounded-lg border p-4" aria-live="polite">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold">Rezultatul acțiunii în bloc</h2>
                  <Button variant="ghost" className="min-h-11" onClick={() => setBulkReports([])}>
                    Închide raportul
                  </Button>
                </div>
                <p className="mt-1 text-sm">{summarizeBulkItemReports(bulkReports)}</p>
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  {bulkReports.map((report) => (
                    <li key={report.id}>
                      „{report.name}”: {BULK_ITEM_OUTCOME_LABELS[report.outcome]}.
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {catalogueError && (
              <p role="alert" className="mb-4 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">
                Potrivirile nu au putut fi calculate acum. Căutările salvate rămân valabile și se
                pot deschide în catalog.
              </p>
            )}
            {visibleSearches.length === 0 ? (
              <PageState
                compact
                title="Nicio căutare în acest filtru"
                description="Nicio căutare salvată nu are dosarul sau eticheta aleasă. Căutările nu au fost șterse."
                action={
                  <Button
                    onClick={() => {
                      setFolderFilter('')
                      setTagFilter('')
                    }}
                  >
                    Arată toate căutările
                  </Button>
                }
              />
            ) : (
              <ul className="grid gap-4 md:grid-cols-2">
                {visibleSearches.map((search) => (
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
                    onOrganizationPending={() => setOrganizationPending(true)}
                    selected={selectedIds.includes(search.id)}
                    onToggleSelected={() => toggleSelected(search.id)}
                  />
                ))}
              </ul>
            )}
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
  onOrganizationPending,
  selected,
  onToggleSelected,
}: {
  search: SavedSearch
  catalogue: Property[] | null
  check: SavedSearchCheck | undefined
  onOpen: () => void
  onDelete: () => void
  userId: string | null
  onSyncState: (state: ShortlistSyncState) => void
  onAlertPreferencePending: () => void
  onOrganizationPending: () => void
  selected: boolean
  onToggleSelected: () => void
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
  const health = useMemo(
    () => diagnoseSavedSearchHealth(catalogue, search),
    [catalogue, search],
  )

  return (
    <li className="rounded-lg border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{search.name}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Alertă:{' '}
            {normalizeAlertPreference(search.alertPreference) === 'visit-only'
              ? 'doar la vizită (manual)'
              : 'la verificarea programată (fără cadență garantată)'}
          </p>
          <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={selected}
              onChange={onToggleSelected}
              aria-label={`Selectează căutarea „${search.name}” pentru acțiuni în bloc`}
            />
            Selectează pentru acțiuni în bloc
          </label>
        </div>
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
            {(health.state === 'zero' || health.state === 'demo-only' || health.state === 'few') && (
              <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50/60 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
                <span className="font-medium">Diagnostic căutare:</span> {health.label}
                {health.diagnosis && health.diagnosis.relaxations.length > 0
                  ? ` Relaxări posibile: ${health.diagnosis.relaxations.slice(0, 3).map((r) => `${r.label} → ${r.count}`).join('; ')}. Deschide căutarea în catalog pentru a le aplica.`
                  : ''}
              </p>
            )}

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
          onOrganizationPending={onOrganizationPending}
          showAlertPreference
          showOrganization
        />
      </div>
    </li>
  )
}
