'use client'

import { useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/ui/page-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useProperties, useZones } from '@/hooks/use-properties'
import { buildCatalogUrl } from '@/lib/catalog-url'
import { formatSector } from '@/lib/utils'
import { aggregateZoneEvidence, type ZoneEvidenceRow } from '@/lib/zone-evidence'

type SortKey = 'median' | 'inventory' | 'name'

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'median', label: 'Mediană €/m² calculată' },
  { key: 'inventory', label: 'Număr de anunțuri' },
  { key: 'name', label: 'Nume' },
]

function sortRows(rows: ZoneEvidenceRow[], sort: SortKey): ZoneEvidenceRow[] {
  const sorted = [...rows]
  if (sort === 'name') {
    sorted.sort((a, b) => a.zone.name.localeCompare(b.zone.name, 'ro-RO'))
  } else if (sort === 'inventory') {
    sorted.sort(
      (a, b) =>
        b.evidence.realListings - a.evidence.realListings ||
        a.zone.name.localeCompare(b.zone.name, 'ro-RO'),
    )
  } else {
    // Zones without a credible median go last, never ranked by the
    // orientative reference figure.
    sorted.sort((a, b) => {
      const am = a.evidence.medianPricePerSqm
      const bm = b.evidence.medianPricePerSqm
      if (am === null && bm === null) return a.zone.name.localeCompare(b.zone.name, 'ro-RO')
      if (am === null) return 1
      if (bm === null) return -1
      return bm - am
    })
  }
  return sorted
}

export function ZoneEvidenceTable() {
  const zonesQuery = useZones()
  const propertiesQuery = useProperties({}, { allPages: true })
  const [sort, setSort] = useState<SortKey>('median')

  const rows = useMemo(() => {
    if (!zonesQuery.data) return []
    return sortRows(
      aggregateZoneEvidence(zonesQuery.data, propertiesQuery.data ?? []),
      sort,
    )
  }, [zonesQuery.data, propertiesQuery.data, sort])

  if (zonesQuery.isLoading || propertiesQuery.isLoading) {
    return (
      <section className="py-12" aria-label="Se încarcă zonele">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Skeleton className="mb-8 h-8 w-48" />
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 rounded-lg" />
            ))}
          </div>
        </div>
      </section>
    )
  }

  if (zonesQuery.isError || propertiesQuery.isError) {
    return (
      <section className="py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <PageState
            tone="error"
            title="Zonele nu s-au încărcat"
            description="Încearcă din nou."
            action={
              <Button
                variant="outline"
                onClick={() => {
                  void zonesQuery.refetch()
                  void propertiesQuery.refetch()
                }}
              >
                Reîncearcă
              </Button>
            }
          />
        </div>
      </section>
    )
  }

  const computedDate = new Date().toLocaleDateString('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  return (
    <section id="zone" className="scroll-mt-20 py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Cartiere</p>
            <h2 className="mt-2 font-display text-3xl font-medium tracking-tight">
              Zone din București, comparate pe dovezi
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
              Mediana €/m² este calculată la {computedDate} din anunțurile active de vânzare,
              excluzând anunțurile demo, și apare doar când eșantionul are cel puțin 3 anunțuri.
              Referința orientativă este separată și nu are încă sursă verificată.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Sortare zone">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Sortează
            </span>
            {SORT_OPTIONS.map((option) => (
              <Button
                key={option.key}
                size="sm"
                variant={sort === option.key ? 'default' : 'outline'}
                aria-pressed={sort === option.key}
                onClick={() => setSort(option.key)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="mt-8 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-y border-border text-xs uppercase tracking-[0.14em] text-muted-foreground">
                <th scope="col" className="py-3 pr-4 font-semibold">Zonă</th>
                <th scope="col" className="py-3 pr-4 font-semibold">Mediană €/m² calculată</th>
                <th scope="col" className="py-3 pr-4 font-semibold">Anunțuri reale</th>
                <th scope="col" className="py-3 pr-4 font-semibold">Vânzare / închiriere</th>
                <th scope="col" className="py-3 pr-4 font-semibold">Referință orientativă</th>
                <th scope="col" className="py-3 font-semibold">
                  <span className="sr-only">Acțiuni</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ zone, evidence }) => (
                <tr key={zone.id} className="border-b border-border align-top">
                  <td className="py-4 pr-4">
                    <a
                      href={`/zone/${zone.slug}`}
                      className="font-display text-base font-medium hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {zone.name}
                    </a>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {zone.sector && <span>{formatSector(zone.sector)}</span>}
                      {zone.isDemo && (
                        <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                          Demo
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="py-4 pr-4 tabular-nums">
                    {evidence.medianPricePerSqm !== null ? (
                      <>
                        <span className="font-semibold">
                          {Math.round(evidence.medianPricePerSqm).toLocaleString('ro-RO')} €/m²
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          n={evidence.saleSample} anunțuri
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">
                        Eșantion insuficient
                        <span className="block text-xs">n={evidence.saleSample} anunțuri de vânzare</span>
                      </span>
                    )}
                  </td>
                  <td className="py-4 pr-4 tabular-nums">
                    {evidence.realListings}
                    {evidence.demoListings > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        +{evidence.demoListings} demo
                      </span>
                    )}
                  </td>
                  <td className="py-4 pr-4 tabular-nums">
                    {evidence.saleCount} / {evidence.rentCount}
                  </td>
                  <td className="py-4 pr-4 tabular-nums text-muted-foreground">
                    {zone.avgPriceSqm
                      ? `${zone.avgPriceSqm.toLocaleString('ro-RO')} €/m²`
                      : '—'}
                  </td>
                  <td className="py-4">
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" asChild>
                        <a href={`/zone/${zone.slug}`}>Dovezi</a>
                      </Button>
                      <Button size="sm" variant="ghost" asChild>
                        <a href={buildCatalogUrl({ selectedZone: zone.name })}>Anunțuri</a>
                      </Button>
                      <Button size="sm" variant="ghost" asChild>
                        <a href={`/zone?compara=${encodeURIComponent(zone.slug)}#comparare-zone`}>
                          Compară
                        </a>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {rows.length === 0 && (
          <p className="mt-6 text-sm text-muted-foreground">Nicio zonă listată momentan.</p>
        )}

        <p className="mt-6 text-xs leading-5 text-muted-foreground">
          Zonele fără mediană credibilă sunt listate la final când sortezi după preț — nu sunt
          clasate după referința orientativă. Metodă și limite în{' '}
          <a className="font-medium text-primary underline-offset-4 hover:underline" href="/analiza-piata">
            analiza pieței
          </a>
          .
        </p>
      </div>
    </section>
  )
}
