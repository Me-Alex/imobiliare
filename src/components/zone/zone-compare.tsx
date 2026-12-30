'use client'

import { useEffect, useMemo, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useProperties, useZones } from '@/hooks/use-properties'
import { buildCatalogUrl } from '@/lib/catalog-url'
import { formatDistanceM } from '@/lib/osm-nearby'
import { formatSector } from '@/lib/utils'
import {
  MAX_COMPARE_ZONES,
  buildZoneCompareUrl,
  buildZoneComparison,
  parseZoneCompareParam,
  selectCompareZones,
  summarizeZoneOsm,
  toggleZoneCompareSelection,
  type ZoneCompareColumn,
  type ZoneCompareNote,
  type ZoneOsmApiResponse,
  type ZoneOsmSummary,
} from '@/lib/zone-compare'

/**
 * Side-by-side zone comparison (Phase 42), embedded on /zone.
 * Selection lives in the URL (/zone?compara=slug1,slug2) so a
 * comparison is shareable. Columns keep selection order — no ranking,
 * no winner; deltas appear only when both medians exist and always
 * carry both sample sizes. OSM counts come from the existing
 * per-zone endpoint (median listing position, demo excluded).
 */

function fmt(value: number): string {
  return Math.round(value).toLocaleString('ro-RO')
}

function fmtSigned(value: number): string {
  const rounded = Math.round(value)
  return `${rounded > 0 ? '+' : ''}${rounded.toLocaleString('ro-RO')}`
}

function fmtDate(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return null
  return date.toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' })
}

const NOTE_TEXT: Record<ZoneCompareNote['code'], (name: string) => string> = {
  single_zone: () => 'O singură zonă selectată — diferențele apar de la două zone în sus.',
  insufficient_median: (name) =>
    `${name}: eșantion insuficient pentru o mediană €/m², deci nu calculăm diferențe pentru ea.`,
  small_sample: (name) =>
    `${name}: mediana se bazează pe puține anunțuri — citește diferențele cu prudență.`,
  iqr_overlap: (name) =>
    `${name}: intervalele intercuartilice se suprapun cu zona de referință, deci diferența de mediană nu este o separare clară de preț.`,
  demo_zone: (name) => `${name}: zonă demonstrativă — cifrele ei nu descriu piața reală.`,
  demo_listings_excluded: (name) =>
    `${name}: anunțurile demo sunt excluse din toate calculele și numărate separat.`,
  insufficient_rent: (name) =>
    `${name}: eșantion insuficient pentru o mediană a chiriei.`,
}

function MedianCell({ column }: { column: ZoneCompareColumn }) {
  const { evidence } = column
  if (evidence.medianPricePerSqm === null) {
    return (
      <span className="text-muted-foreground">
        Eșantion insuficient
        <span className="block text-xs">n={evidence.saleSample} anunțuri de vânzare</span>
      </span>
    )
  }
  return (
    <>
      <span className="font-semibold">{fmt(evidence.medianPricePerSqm)} €/m²</span>
      <span className="block text-xs text-muted-foreground">
        n={evidence.saleSample} anunțuri de vânzare
      </span>
      {evidence.pricePerSqmQ1 !== null && evidence.pricePerSqmQ3 !== null ? (
        <span className="block text-xs text-muted-foreground">
          Q1–Q3: {fmt(evidence.pricePerSqmQ1)}–{fmt(evidence.pricePerSqmQ3)} €/m²
        </span>
      ) : evidence.pricePerSqmMin !== null && evidence.pricePerSqmMax !== null ? (
        <span className="block text-xs text-muted-foreground">
          interval observat: {fmt(evidence.pricePerSqmMin)}–{fmt(evidence.pricePerSqmMax)} €/m²
        </span>
      ) : null}
    </>
  )
}

function DeltaCell({
  column,
  kind,
}: {
  column: ZoneCompareColumn
  kind: 'reference' | 'platform'
}) {
  if (kind === 'reference' && column.isReference) {
    return <span className="text-muted-foreground">zonă de referință</span>
  }
  const delta = kind === 'reference' ? column.medianVsReference : column.medianVsPlatform
  if (!delta) {
    return (
      <span className="text-muted-foreground">
        nu se calculează
        <span className="block text-xs">lipsește o mediană credibilă pe una dintre părți</span>
      </span>
    )
  }
  return (
    <>
      <span className="font-medium">
        {fmtSigned(delta.eurPerSqm)} €/m²
        {delta.percent !== null && (
          <>
            {' '}
            ({delta.percent > 0 ? '+' : ''}
            {delta.percent.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%)
          </>
        )}
      </span>
      <span className="block text-xs text-muted-foreground">
        n={delta.sample} față de n={delta.referenceSample}
        {delta.weakBasis ? ' · bază slabă (eșantion mic)' : ''}
      </span>
      {kind === 'reference' && column.iqrOverlapWithReference && (
        <span className="block text-xs text-muted-foreground">
          intervalele Q1–Q3 se suprapun
        </span>
      )}
    </>
  )
}

function OsmCell({ summary, loading }: { summary: ZoneOsmSummary; loading: boolean }) {
  if (loading) return <span className="text-muted-foreground">Se încarcă…</span>
  if (summary.status === 'demo') {
    return <span className="text-muted-foreground">zonă demo — fără împrejurimi</span>
  }
  if (summary.status === 'insufficient_listings') {
    return (
      <span className="text-muted-foreground">
        prea puține anunțuri reale cu poziție
        <span className="block text-xs">
          n={summary.coordinatedListings ?? 0}, minim {summary.minimumListings ?? 3} pentru un
          punct de referință
        </span>
      </span>
    )
  }
  if (summary.status !== 'ok') {
    return <span className="text-muted-foreground">indisponibil acum</span>
  }
  return (
    <span className="text-xs text-muted-foreground">
      rază {((summary.radiusM ?? 0) / 1000).toLocaleString('ro-RO', { maximumFractionDigits: 1 })}{' '}
      km · punct median al anunțurilor reale (n={summary.coordinatedListings ?? 0})
      {fmtDate(summary.fetchedAt) ? ` · preluat ${fmtDate(summary.fetchedAt)}` : ''}
    </span>
  )
}

interface CompareRow {
  key: string
  label: string
  cell: (column: ZoneCompareColumn, index: number) => React.ReactNode
}

export function ZoneCompare() {
  const zonesQuery = useZones()
  const propertiesQuery = useProperties({}, { allPages: true })
  const [slugs, setSlugs] = useState<string[] | null>(null)

  useEffect(() => {
    // Read once on mount: the URL at arrival defines the comparison
    // (same pattern as /compara; window is unavailable during SSR).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSlugs(parseZoneCompareParam(window.location.search))
  }, [])

  const zones = useMemo(() => zonesQuery.data ?? [], [zonesQuery.data])
  const selection = useMemo(
    () => selectCompareZones(zones, slugs ?? []),
    [zones, slugs],
  )
  const comparison = useMemo(
    () => buildZoneComparison(selection.selected, propertiesQuery.data ?? []),
    [selection.selected, propertiesQuery.data],
  )

  const osmQueries = useQueries({
    queries: selection.selected.map((zone) => ({
      queryKey: ['osm-nearby', `/api/zones/${encodeURIComponent(zone.slug)}/osm`],
      queryFn: async (): Promise<ZoneOsmApiResponse> => {
        const response = await fetch(`/api/zones/${encodeURIComponent(zone.slug)}/osm`)
        if (!response.ok && response.status !== 404) return { status: 'unavailable' }
        return (await response.json()) as ZoneOsmApiResponse
      },
      enabled: !zone.isDemo,
      staleTime: 60 * 60 * 1000,
      retry: false,
    })),
  })
  const osmSummaries = selection.selected.map((zone, index) =>
    summarizeZoneOsm(zone, osmQueries[index]?.data ?? null),
  )

  const toggle = (slug: string) => {
    const next = toggleZoneCompareSelection(slugs ?? [], slug)
    setSlugs(next)
    window.history.replaceState(null, '', buildZoneCompareUrl(next))
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success('Linkul comparației a fost copiat.')
    } catch {
      toast.error('Linkul nu a putut fi copiat. Copiază adresa din bara browserului.')
    }
  }

  if (zonesQuery.isLoading || propertiesQuery.isLoading || slugs === null) return null
  if (zonesQuery.isError || propertiesQuery.isError) return null

  const computedDate = new Date().toLocaleDateString('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const { columns, platform, notes } = comparison
  const nameBySlug = new Map(columns.map((column) => [column.zone.slug, column.zone.name]))

  const rows: CompareRow[] = [
    {
      key: 'sector',
      label: 'Sector',
      cell: (column) => (column.zone.sector ? formatSector(column.zone.sector) : '—'),
    },
    { key: 'median', label: 'Mediană €/m² calculată (vânzare)', cell: (column) => <MedianCell column={column} /> },
    {
      key: 'delta-reference',
      label: 'Diferență față de prima zonă selectată',
      cell: (column) => <DeltaCell column={column} kind="reference" />,
    },
    {
      key: 'delta-platform',
      label: `Diferență față de mediana platformei${platform.median !== null ? ` (${fmt(platform.median)} €/m², n=${platform.sample})` : ''}`,
      cell: (column) => <DeltaCell column={column} kind="platform" />,
    },
    {
      key: 'median-price',
      label: 'Preț median de vânzare',
      cell: (column) =>
        column.evidence.medianSalePrice !== null ? (
          <>
            {fmt(column.evidence.medianSalePrice)} €
            <span className="block text-xs text-muted-foreground">
              n={column.evidence.saleSample}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">Eșantion insuficient (n={column.evidence.saleSample})</span>
        ),
    },
    {
      key: 'median-area',
      label: 'Suprafață mediană (vânzare)',
      cell: (column) =>
        column.evidence.medianAreaSqm !== null ? (
          <>
            {fmt(column.evidence.medianAreaSqm)} m²
            <span className="block text-xs text-muted-foreground">
              n={column.evidence.saleSample}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">Eșantion insuficient (n={column.evidence.saleSample})</span>
        ),
    },
    {
      key: 'median-rent',
      label: 'Chirie mediană',
      cell: (column) =>
        column.evidence.medianRent !== null ? (
          <>
            {fmt(column.evidence.medianRent)} €/lună
            <span className="block text-xs text-muted-foreground">
              n={column.evidence.rentSample} anunțuri de închiriere
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">
            Eșantion insuficient (n={column.evidence.rentSample} închirieri)
          </span>
        ),
    },
    {
      key: 'inventory',
      label: 'Anunțuri reale (vânzare / închiriere)',
      cell: (column) => (
        <>
          {column.evidence.realListings} ({column.evidence.saleCount} / {column.evidence.rentCount})
          {column.evidence.demoListings > 0 && (
            <span className="block text-xs text-muted-foreground">
              +{column.evidence.demoListings} demo, excluse din calcule
            </span>
          )}
        </>
      ),
    },
    {
      key: 'freshness',
      label: 'Anunțuri noi (30 de zile) / cel mai recent',
      cell: (column) => (
        <>
          {column.evidence.addedLast30Days}
          <span className="block text-xs text-muted-foreground">
            {fmtDate(column.evidence.newestListingAt)
              ? `cel mai recent: ${fmtDate(column.evidence.newestListingAt)}`
              : 'niciun anunț real datat'}
          </span>
        </>
      ),
    },
    {
      key: 'composition',
      label: 'Compoziție (tipuri, anunțuri reale)',
      cell: (column) =>
        column.evidence.byType.length ? (
          <span className="text-xs leading-5">
            {column.evidence.byType.map((item) => `${item.label}: ${item.count}`).join(' · ')}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: 'rooms',
      label: 'Camere (anunțuri reale)',
      cell: (column) =>
        column.evidence.byRooms.length ? (
          <span className="text-xs leading-5">
            {column.evidence.byRooms.map((item) => `${item.label}: ${item.count}`).join(' · ')}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: 'orientative',
      label: 'Referință orientativă (sursă neverificată, nu intră în diferențe)',
      cell: (column) => (
        <span className="text-muted-foreground">
          {column.zone.avgPriceSqm ? `${fmt(column.zone.avgPriceSqm)} €/m²` : '—'}
        </span>
      ),
    },
    {
      key: 'osm-basis',
      label: 'Împrejurimi OpenStreetMap — bază',
      cell: (_column, index) => (
        <OsmCell
          summary={osmSummaries[index] as ZoneOsmSummary}
          loading={Boolean(osmQueries[index]?.isLoading)}
        />
      ),
    },
    ...(osmSummaries[0]?.categories ?? []).map(
      (category, categoryIndex): CompareRow => ({
        key: `osm-${category.key}`,
        label: `${category.label} cu nume în rază (OSM)`,
        cell: (_column, index) => {
          const summary = osmSummaries[index] as ZoneOsmSummary
          const entry = summary.categories[categoryIndex]
          if (osmQueries[index]?.isLoading) {
            return <span className="text-muted-foreground">Se încarcă…</span>
          }
          if (!entry || entry.count === null) {
            return <span className="text-muted-foreground">—</span>
          }
          return (
            <>
              {entry.count}
              {entry.nearestName && entry.nearestDistanceM !== null && (
                <span className="block text-xs text-muted-foreground">
                  cel mai apropiat: {entry.nearestName} · {formatDistanceM(entry.nearestDistanceM)}
                </span>
              )}
            </>
          )
        },
      }),
    ),
    {
      key: 'osm-total',
      label: 'Total puncte cu nume în rază (OSM)',
      cell: (_column, index) => {
        const summary = osmSummaries[index] as ZoneOsmSummary
        return summary.totalNamed !== null ? (
          summary.totalNamed
        ) : (
          <span className="text-muted-foreground">—</span>
        )
      },
    },
  ]

  return (
    <section id="comparare-zone" className="scroll-mt-20 border-t border-border py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="eyebrow">Comparare zone</p>
        <h2 className="mt-2 font-display text-3xl font-medium tracking-tight">
          Zone una lângă alta, pe aceleași dovezi
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Alege între 2 și {MAX_COMPARE_ZONES} zone. Coloanele rămân în ordinea selecției — nu
          facem clasament și nu declarăm un câștigător. Medianele sunt calculate la {computedDate}{' '}
          din anunțurile reale active, excluzând demo; diferențele apar doar când ambele mediane
          există și arată eșantioanele (n=) din spate. Linkul paginii păstrează selecția.
        </p>

        <fieldset className="mt-6">
          <legend className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Zone de comparat ({columns.length}/{MAX_COMPARE_ZONES})
          </legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {zones.map((zone) => {
              const checked = (slugs ?? []).includes(zone.slug)
              const disabled = !checked && (slugs ?? []).length >= MAX_COMPARE_ZONES
              return (
                <label
                  key={zone.id}
                  className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                    checked ? 'border-primary bg-primary/5' : 'border-border'
                  } ${disabled ? 'opacity-50' : ''}`}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggle(zone.slug)}
                  />
                  <span>{zone.name}</span>
                  {zone.isDemo && (
                    <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                      Demo
                    </Badge>
                  )}
                </label>
              )
            })}
          </div>
        </fieldset>

        {selection.unknownSlugs.length > 0 && (
          <p className="mt-4 text-sm text-muted-foreground" role="status">
            Zone necunoscute în link, ignorate: {selection.unknownSlugs.join(', ')}.
          </p>
        )}
        {selection.truncatedSlugs.length > 0 && (
          <p className="mt-4 text-sm text-muted-foreground" role="status">
            Comparăm cel mult {MAX_COMPARE_ZONES} zone; rămase în afara comparației:{' '}
            {selection.truncatedSlugs.join(', ')}.
          </p>
        )}

        {columns.length === 0 ? (
          <p className="mt-8 text-sm text-muted-foreground">
            Nicio zonă selectată încă. Bifează cel puțin două zone ca să le vezi una lângă alta.
          </p>
        ) : (
          <>
            <div className="mt-8 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-y border-border align-top">
                    <th scope="col" className="py-3 pr-4 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      Indicator
                    </th>
                    {columns.map((column) => (
                      <th key={column.zone.id} scope="col" className="py-3 pr-4">
                        <a
                          href={`/zone/${column.zone.slug}`}
                          className="font-display text-base font-medium hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          {column.zone.name}
                        </a>
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-xs font-normal text-muted-foreground">
                          {column.isReference && <span>referință pentru diferențe</span>}
                          {column.zone.isDemo && (
                            <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                              Demo
                            </Badge>
                          )}
                        </span>
                        <span className="mt-2 flex flex-wrap gap-2">
                          <Button size="sm" variant="ghost" onClick={() => toggle(column.zone.slug)}>
                            Scoate
                          </Button>
                          <Button size="sm" variant="ghost" asChild>
                            <a href={buildCatalogUrl({ selectedZone: column.zone.name })}>Anunțuri</a>
                          </Button>
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.key} className="border-b border-border align-top">
                      <th scope="row" className="py-3 pr-4 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                        {row.label}
                      </th>
                      {columns.map((column, index) => (
                        <td key={column.zone.id} className="py-3 pr-4 tabular-nums">
                          {row.cell(column, index)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {notes.length > 0 && (
              <ul className="mt-6 space-y-1.5 text-xs leading-5 text-muted-foreground">
                {notes.map((note, index) => (
                  <li key={`${note.code}-${note.zoneSlug ?? ''}-${index}`}>
                    {NOTE_TEXT[note.code](
                      note.zoneSlug ? (nameBySlug.get(note.zoneSlug) ?? note.zoneSlug) : '',
                    )}
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-4 text-xs leading-5 text-muted-foreground">
              Prețurile sunt prețuri cerute în anunțuri, nu prețuri de tranzacție. Numărătorile
              OpenStreetMap sunt puncte cu nume cartografiate în rază față de poziția mediană a
              anunțurilor reale din zonă; acoperirea OSM poate fi incompletă — absența unui punct
              nu înseamnă absență în realitate. ©{' '}
              <a
                className="font-medium text-primary underline-offset-4 hover:underline"
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                OpenStreetMap contributors
              </a>{' '}
              (ODbL).
            </p>

            {columns.length >= 2 && (
              <div className="mt-6">
                <Button variant="outline" onClick={copyLink}>
                  Copiază linkul comparației
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
