'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Heart, Scale } from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer, PageHero } from '@/components/layout'
import { PropertyCard } from '@/components/property/property-card'
import { ShareShortlistPanel } from '@/components/shortlist/share-shortlist-panel'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/ui/page-state'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/auth-context'
import { getPropertiesByIds } from '@/lib/api'
import { SYNC_STATE_LABELS, type ShortlistSyncState } from '@/lib/shortlist-sync'
import { pushFavoriteMeta, syncFavoriteMeta } from '@/lib/shortlist-sync-client'
import {
  buildCompareUrl,
  DEFAULT_FAVORITE_META,
  filterAndSortShortlist,
  parseFavoriteMetaMap,
  priceChangeSinceSaved,
  readFavoriteMetaMap,
  SHORTLIST_META_UPDATED,
  SHORTLIST_STATUSES,
  shortlistStatusLabel,
  updateFavoriteMeta,
  type FavoriteMeta,
  type ShortlistSort,
  type ShortlistStatus,
} from '@/lib/shortlist'
import type { Property } from '@/lib/types'
import { formatDateRO, formatPrice } from '@/lib/utils'
import { useAppStore } from '@/store/use-app-store'

function useFavoriteMetaMap(): Record<string, FavoriteMeta> {
  const snapshot = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(SHORTLIST_META_UPDATED, onChange)
      window.addEventListener('storage', onChange)
      return () => {
        window.removeEventListener(SHORTLIST_META_UPDATED, onChange)
        window.removeEventListener('storage', onChange)
      }
    },
    () => JSON.stringify(readFavoriteMetaMap()),
    () => '{}',
  )
  return useMemo(() => parseFavoriteMetaMap(JSON.parse(snapshot)), [snapshot])
}

const SORT_OPTIONS: { value: ShortlistSort; label: string }[] = [
  { value: 'recent', label: 'Salvate recent' },
  { value: 'price-asc', label: 'Preț crescător' },
  { value: 'price-desc', label: 'Preț descrescător' },
  { value: 'price-drop', label: 'Cea mai mare scădere de preț' },
]

export function FavoritePage() {
  const favorites = useAppStore((state) => state.favorites)
  const favoritesLoading = useAppStore((state) => state.favoritesLoading)
  const favoritesError = useAppStore((state) => state.favoritesError)
  const compareList = useAppStore((state) => state.compareList)
  const toggleCompare = useAppStore((state) => state.toggleCompare)
  const navigateTo = useAppStore((state) => state.navigateTo)
  const metaMap = useFavoriteMetaMap()
  const { user } = useAuth()
  const [syncState, setSyncState] = useState<ShortlistSyncState | null>(null)

  useEffect(() => {
    let cancelled = false
    void syncFavoriteMeta(user?.id ?? null).then((state) => {
      if (!cancelled) setSyncState(state)
    })
    return () => { cancelled = true }
  }, [user?.id])
  const [properties, setProperties] = useState<Property[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [statusFilter, setStatusFilter] = useState<ShortlistStatus | 'toate'>('toate')
  const [sort, setSort] = useState<ShortlistSort>('recent')

  useEffect(() => {
    let cancelled = false
    if (favorites.length === 0) return
    getPropertiesByIds(favorites)
      .then((props) => {
        if (cancelled) return
        setProperties(
          favorites
            .map((id) => props.find((p) => p.id === id))
            .filter((p): p is Property => Boolean(p)),
        )
        setLoadError(false)
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
    return () => {
      cancelled = true
    }
  }, [favorites])

  const effectiveProperties = useMemo(
    () => (favorites.length === 0 ? [] : properties),
    [favorites.length, properties],
  )
  const visible = useMemo(
    () => (effectiveProperties ? filterAndSortShortlist(effectiveProperties, metaMap, statusFilter, sort) : []),
    [effectiveProperties, metaMap, statusFilter, sort],
  )
  const compareReady = compareList.filter((id) => favorites.includes(id))

  return (
    <>
      <PageHero
        icon={Heart}
        title="Lista scurtă"
        description="Proprietățile salvate, cu stare și notițe private."
        breadcrumb={[{ label: 'Cont', page: 'dashboard' }, { label: 'Favorite' }]}
      />
      <PageContainer as="section" className="py-6 sm:py-8">
        {syncState && (
          <p className="mb-4 text-sm text-muted-foreground" aria-live="polite">
            Stare, notițe și preț de la salvare: {SYNC_STATE_LABELS[syncState]}
          </p>
        )}
        {favoritesError && (
          <p role="alert" className="mb-4 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">
            {favoritesError} Lista afișată poate fi cea din acest browser.
          </p>
        )}

        {favorites.length > 0 && effectiveProperties === null && !loadError ? (
          <PageState compact tone="loading" title="Se încarcă favoritele" description="Pregătim proprietățile salvate." />
        ) : loadError ? (
          <PageState
            title="Favoritele nu au putut fi încărcate"
            description="Verifică conexiunea și încearcă din nou."
            action={<Button onClick={() => window.location.reload()}>Încearcă din nou</Button>}
          />
        ) : !effectiveProperties || effectiveProperties.length === 0 ? (
          <PageState
            title={favoritesLoading ? 'Se sincronizează favoritele' : 'Nu ai proprietăți favorite'}
            description="Salvează o proprietate din catalog ca să o regăsești aici, cu stare și notițe."
            action={<Button onClick={() => navigateTo('proprietati')}>Vezi proprietățile</Button>}
          />
        ) : (
          <>
            <ShareShortlistPanel favoriteIds={favorites} metaMap={metaMap} />
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="eyebrow">Filtrează după stare</p>
                <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Filtru după stare">
                  <Button
                    variant={statusFilter === 'toate' ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={statusFilter === 'toate'}
                    onClick={() => setStatusFilter('toate')}
                  >
                    Toate ({effectiveProperties.length})
                  </Button>
                  {SHORTLIST_STATUSES.map(({ value, label }) => {
                    const count = effectiveProperties.filter(
                      (p) => (metaMap[p.id] ?? DEFAULT_FAVORITE_META).status === value,
                    ).length
                    return (
                      <Button
                        key={value}
                        variant={statusFilter === value ? 'default' : 'outline'}
                        size="sm"
                        aria-pressed={statusFilter === value}
                        onClick={() => setStatusFilter(value)}
                      >
                        {label} ({count})
                      </Button>
                    )
                  })}
                </div>
              </div>
              <label className="text-sm">
                <span className="eyebrow mb-2 block">Ordonează</span>
                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as ShortlistSort)}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {compareReady.length >= 2 && (
              <p className="mb-6 rounded-lg border bg-card p-3 text-sm">
                <Scale className="mr-2 inline h-4 w-4 text-primary" aria-hidden="true" />
                Ai {compareReady.length} proprietăți din lista scurtă în comparație.{' '}
                <a href={buildCompareUrl(compareReady)} className="font-medium text-primary underline">
                  Deschide comparația
                </a>
              </p>
            )}

            {visible.length === 0 ? (
              <PageState
                compact
                title={`Nicio proprietate cu starea „${statusFilter === 'toate' ? '' : shortlistStatusLabel(statusFilter)}”`}
                description="Schimbă starea unei proprietăți din lista scurtă sau alege alt filtru."
              />
            ) : (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {visible.map((property) => (
                  <ShortlistItem
                    key={property.id}
                    property={property}
                    meta={metaMap[property.id] ?? DEFAULT_FAVORITE_META}
                    inCompare={compareList.includes(property.id)}
                    compareFull={compareList.length >= 3}
                    onToggleCompare={() => toggleCompare(property.id)}
                    userId={user?.id ?? null}
                    onSyncState={setSyncState}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </PageContainer>
    </>
  )
}

function ShortlistItemInner({
  property,
  meta,
  inCompare,
  compareFull,
  onToggleCompare,
  userId,
  onSyncState,
}: {
  property: Property
  meta: FavoriteMeta
  inCompare: boolean
  compareFull: boolean
  onToggleCompare: () => void
  userId: string | null
  onSyncState: (state: ShortlistSyncState) => void
}) {
  const [note, setNote] = useState(meta.note)
  const change = priceChangeSinceSaved(meta, property)

  const saveNote = () => {
    if (note === meta.note) return
    updateFavoriteMeta(property.id, { note })
    void pushFavoriteMeta(userId, property.id).then((state) => {
      onSyncState(state)
      toast.success(
        state === 'synced'
          ? 'Notița a fost salvată în contul tău.'
          : 'Notița a fost salvată în acest browser.',
      )
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <PropertyCard property={property} viewMode="grid" />
      <div className="rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-sm">
            <span className="sr-only">Starea pentru {property.title}</span>
            <select
              value={meta.status}
              onChange={(event) => {
                updateFavoriteMeta(property.id, { status: event.target.value as ShortlistStatus })
                void pushFavoriteMeta(userId, property.id).then(onSyncState)
              }}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm font-medium"
            >
              {SHORTLIST_STATUSES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant={inCompare ? 'default' : 'outline'}
            size="sm"
            aria-pressed={inCompare}
            disabled={!inCompare && compareFull}
            onClick={onToggleCompare}
            className="gap-1.5"
          >
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            {inCompare ? 'În comparație' : compareFull ? 'Comparația e plină (3)' : 'Compară'}
          </Button>
        </div>

        <p className="mt-3 text-sm tabular-nums">
          {change === null ? (
            <span className="text-muted-foreground">
              Preț la salvare necunoscut — a fost salvat înainte de această funcție sau de pe alt
              dispozitiv.
            </span>
          ) : change.direction === 'same' ? (
            <>
              Preț neschimbat de la salvare ({formatPrice(meta.savedPrice!, meta.savedCurrency ?? 'EUR')}
              {meta.savedAt ? `, ${formatDateRO(meta.savedAt)}` : ''}).
            </>
          ) : (
            <>
              <span className={change.direction === 'down' ? 'font-semibold text-primary' : 'font-semibold'}>
                {change.direction === 'down' ? 'Scăzut' : 'Crescut'} cu{' '}
                {formatPrice(Math.abs(change.delta), meta.savedCurrency ?? 'EUR')} (
                {change.deltaPercent > 0 ? '+' : ''}
                {change.deltaPercent.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%)
              </span>{' '}
              față de prețul de la salvare, {formatPrice(meta.savedPrice!, meta.savedCurrency ?? 'EUR')}
              {meta.savedAt ? ` (${formatDateRO(meta.savedAt)})` : ''}.
            </>
          )}
        </p>
        {!property.isDemo && property.priceLastChangeAt && property.previousPrice ? (
          <p className="mt-1 text-sm tabular-nums text-muted-foreground">
            Ultima modificare înregistrată în istoric:{' '}
            {formatPrice(property.previousPrice, property.previousCurrency ?? property.currency)}{' '}
            → {formatPrice(property.price, property.currency)}
            {property.priceChangePercent !== null && property.priceChangePercent !== undefined
              ? ` (${property.priceChangePercent > 0 ? '+' : ''}${property.priceChangePercent.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%)`
              : ''}
            , {formatDateRO(property.priceLastChangeAt.slice(0, 10))}.
          </p>
        ) : null}

        <label className="mt-3 block text-sm">
          <span className="eyebrow">Notița ta privată</span>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onBlur={saveNote}
            rows={2}
            maxLength={1000}
            placeholder="Ex.: de întrebat despre comision și certificat energetic"
            className="mt-2"
            aria-label={`Notiță pentru ${property.title}`}
          />
        </label>
        {note !== meta.note && (
          <Button size="sm" className="mt-2" onClick={saveNote}>
            Salvează notița
          </Button>
        )}
      </div>
    </div>
  )
}

function ShortlistItem(props: Parameters<typeof ShortlistItemInner>[0]) {
  return <ShortlistItemInner key={`${props.property.id}:${props.meta.note}`} {...props} />
}
