'use client'

import { MapPin } from 'lucide-react'
import { PageContainer, PageHero } from '@/components/layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/ui/page-state'
import { useZones } from '@/hooks/use-properties'
import { buildCatalogUrl } from '@/lib/catalog-url'
import { useAppStore } from '@/store/use-app-store'

export function ZonaPage() {
  const navigateTo = useAppStore((state) => state.navigateTo)
  const { data: zones, isLoading, isError, refetch } = useZones()
  const slug = typeof window !== 'undefined'
    ? decodeURIComponent(window.location.pathname.replace(/^\/zone\//, '').replace(/\/$/, ''))
    : ''
  const zone = zones?.find((item) => item.slug === slug)

  if (isLoading) {
    return (
      <PageContainer as="section" className="py-10">
        <PageState compact tone="loading" title="Se încarcă zona" description="Pregătim datele zonei." />
      </PageContainer>
    )
  }
  if (isError) {
    return (
      <PageContainer as="section" className="py-10">
        <PageState
          tone="error"
          title="Zona nu s-a încărcat"
          description="Încearcă din nou sau vezi toate zonele."
          action={(
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => void refetch()}>Reîncearcă</Button>
              <Button onClick={() => navigateTo('zone')}>Toate zonele</Button>
            </div>
          )}
        />
      </PageContainer>
    )
  }
  if (!zone) {
    return (
      <PageContainer as="section" className="py-10">
        <PageState
          title="Zona nu a fost găsită"
          description="Linkul poate fi vechi sau zona nu mai este listată."
          action={<Button onClick={() => navigateTo('zone')}>Vezi toate zonele</Button>}
        />
      </PageContainer>
    )
  }

  let popularFor: string[] = []
  try {
    const parsed = JSON.parse(zone.popularFor)
    if (Array.isArray(parsed)) popularFor = parsed.filter((item) => typeof item === 'string')
  } catch {
    popularFor = []
  }

  return (
    <>
      <PageHero
        icon={MapPin}
        title={zone.name}
        description={zone.description ?? 'Date orientative despre zonă și ofertele disponibile.'}
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Zone', page: 'zone' }, { label: zone.name }]}
      />
      <PageContainer as="section" className="py-8 sm:py-10">
        <div className="flex flex-wrap items-center gap-2">
          {zone.sector && <Badge variant="secondary">{zone.sector}</Badge>}
          {zone.isDemo && <Badge variant="outline">Demo</Badge>}
          {zone._count && <Badge variant="outline">{zone._count.properties} proprietăți listate</Badge>}
        </div>
        <dl className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-border bg-card p-5 shadow-none">
            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Preț mediu orientativ</dt>
            <dd className="mt-2 font-display text-2xl font-medium tabular-nums">
              {zone.avgPriceSqm ? `${zone.avgPriceSqm.toLocaleString('ro-RO')} €/m²` : 'La cerere'}
            </dd>
            <p className="mt-1 text-xs text-muted-foreground">Valoare orientativă, fără sursă verificată încă. Verifică anunțurile curente.</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-5 shadow-none">
            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Cerere</dt>
            <dd className="mt-2 font-display text-2xl font-medium">{zone.demand || '—'}</dd>
          </div>
          <div className="rounded-lg border border-border bg-card p-5 shadow-none">
            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Potrivit pentru</dt>
            <dd className="mt-2 text-base font-medium">{popularFor.length ? popularFor.join(', ') : '—'}</dd>
          </div>
        </dl>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild>
            <a href={buildCatalogUrl({ selectedZone: zone.name })}>Vezi proprietățile din {zone.name}</a>
          </Button>
          <Button variant="outline" onClick={() => navigateTo('analiza')}>Analiza pieței</Button>
          <Button variant="outline" onClick={() => navigateTo('zone')}>Toate zonele</Button>
        </div>
      </PageContainer>
    </>
  )
}
