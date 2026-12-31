'use client'

import { useMemo } from 'react'
import { MapPin } from 'lucide-react'
import { PageContainer, PageHero } from '@/components/layout'
import { PropertyCard } from '@/components/property/property-card'
import { OsmNearby } from '@/components/osm-nearby'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PageState } from '@/components/ui/page-state'
import { useProperties, useZones } from '@/hooks/use-properties'
import { buildCatalogUrl } from '@/lib/catalog-url'
import { formatPrice, formatSector } from '@/lib/utils'
import {
  MIN_MEDIAN_SAMPLE,
  computePlatformMedianPricePerSqm,
  computeZoneEvidence,
  listingsInZone,
  parsePopularFor,
} from '@/lib/zone-evidence'
import { useAppStore } from '@/store/use-app-store'
import { ShareButtons } from '@/components/share-buttons'

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('ro-RO')
}

function EvidenceFigure({
  label,
  value,
  note,
}: {
  label: string
  value: string
  note?: string
}) {
  return (
    <div className="border-t border-border py-4">
      <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-1 font-display text-2xl font-medium tabular-nums">{value}</dd>
      {note && <p className="mt-1 text-xs leading-5 text-muted-foreground">{note}</p>}
    </div>
  )
}

export function ZonaPage() {
  const navigateTo = useAppStore((state) => state.navigateTo)
  const zonesQuery = useZones()
  const propertiesQuery = useProperties({}, { allPages: true })
  const slug =
    typeof window !== 'undefined'
      ? decodeURIComponent(window.location.pathname.replace(/^\/zone\//, '').replace(/\/$/, ''))
      : ''
  const zone = zonesQuery.data?.find((item) => item.slug === slug)
  const properties = useMemo(() => propertiesQuery.data ?? [], [propertiesQuery.data])

  const evidence = useMemo(
    () => (zone ? computeZoneEvidence(properties, zone.name) : null),
    [properties, zone],
  )
  const platform = useMemo(() => computePlatformMedianPricePerSqm(properties), [properties])
  const zoneListings = useMemo(
    () =>
      zone
        ? [...listingsInZone(properties, zone.name)].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          )
        : [],
    [properties, zone],
  )

  if (zonesQuery.isLoading || propertiesQuery.isLoading) {
    return (
      <PageContainer as="section" className="py-10">
        <PageState compact tone="loading" title="Se încarcă zona" description="Pregătim datele zonei." />
      </PageContainer>
    )
  }
  if (zonesQuery.isError || propertiesQuery.isError) {
    return (
      <PageContainer as="section" className="py-10">
        <PageState
          tone="error"
          title="Zona nu s-a încărcat"
          description="Încearcă din nou sau vezi toate zonele."
          action={(
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  void zonesQuery.refetch()
                  void propertiesQuery.refetch()
                }}
              >
                Reîncearcă
              </Button>
              <Button onClick={() => navigateTo('zone')}>Toate zonele</Button>
            </div>
          )}
        />
      </PageContainer>
    )
  }
  if (!zone || !evidence) {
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

  const popularFor = parsePopularFor(zone.popularFor)
  const computedDate = new Date().toLocaleDateString('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const allDemo = evidence.totalListings > 0 && evidence.realListings === 0

  // Compromisuri derived only from the computed evidence — nothing invented.
  const compromisuri: string[] = []
  if (evidence.medianPricePerSqm !== null && platform.median !== null) {
    const ratio = evidence.medianPricePerSqm / platform.median
    if (ratio >= 1.15) {
      compromisuri.push(
        `Prețul median pe m² din anunțuri este cu circa ${Math.round((ratio - 1) * 100)}% peste mediana anunțurilor de vânzare de pe platformă (n=${platform.sample}).`,
      )
    } else if (ratio <= 0.85) {
      compromisuri.push(
        `Prețul median pe m² din anunțuri este cu circa ${Math.round((1 - ratio) * 100)}% sub mediana anunțurilor de vânzare de pe platformă (n=${platform.sample}) — verifică starea și poziția exactă a fiecărui anunț.`,
      )
    }
  }
  if (evidence.realListings > 0 && evidence.saleSample < MIN_MEDIAN_SAMPLE) {
    compromisuri.push(
      `Ofertă redusă în platformă: doar ${evidence.realListings} anunțuri reale în zonă, prea puține pentru o mediană credibilă.`,
    )
  }
  if (evidence.medianAreaSqm !== null && evidence.medianAreaSqm < 50) {
    compromisuri.push(
      `Suprafețe mici în ofertă: suprafața mediană a anunțurilor de vânzare este ${formatNumber(evidence.medianAreaSqm)} m².`,
    )
  }
  if (evidence.rentCount > 0 && evidence.saleCount === 0) {
    compromisuri.push('În platformă există doar anunțuri de închiriere în această zonă, niciunul de vânzare.')
  }

  return (
    <>
      <PageHero
        icon={MapPin}
        title={zone.name}
        description={zone.description ?? 'Date despre zonă, calculate din anunțurile platformei.'}
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Zone', page: 'zone' }, { label: zone.name }]}
      />
      <PageContainer as="section" className="py-8 sm:py-10">
        <div className="flex flex-wrap items-center gap-2">
          {zone.sector && <Badge variant="secondary">{formatSector(zone.sector)}</Badge>}
          {zone.isDemo && <Badge variant="outline">Demo · date demonstrative</Badge>}
          <Badge variant="outline">
            <span className="tabular-nums">{evidence.totalListings}</span>&nbsp;anunțuri în platformă
            {evidence.demoListings > 0 && <>&nbsp;({evidence.demoListings} demo)</>}
          </Badge>
        </div>
        <div className="mt-4">
          <ShareButtons
            path={`/zone/${zone.slug}`}
            title={`${zone.name} — proprietăți și prețuri | HQS Imobiliare`}
            text={`${zone.name}, București${zone.isDemo ? ' (date demonstrative)' : ''}`}
          />
        </div>

        <section aria-labelledby="dovezi" className="mt-10">
          <p className="eyebrow">Dovezi din anunțuri</p>
          <h2 id="dovezi" className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">
            Ce arată anunțurile din {zone.name}
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            Cifre calculate la {computedDate} din anunțurile active de pe platformă.
            Anunțurile demo sunt excluse din calcule
            {evidence.demoListings > 0 && <> ({evidence.demoListings} excluse aici)</>}.
            {evidence.expiredExcluded > 0 && <> Anunțurile neconfirmate de peste 120 de zile sunt excluse din mediane ({evidence.expiredExcluded} aici), până la reconfirmare.</>}
            Vânzarea și închirierea nu sunt amestecate.
          </p>

          {allDemo ? (
            <div className="mt-6 rounded-lg border border-dashed border-border bg-card p-5">
              <p className="text-sm leading-6">
                Toate anunțurile din această zonă sunt demonstrative (Demo), așa că nu
                calculăm o mediană din ele. Cifrele apar când există anunțuri reale.
              </p>
            </div>
          ) : evidence.medianPricePerSqm === null ? (
            <div className="mt-6 rounded-lg border border-dashed border-border bg-card p-5">
              <p className="text-sm leading-6">
                Prea puține anunțuri de vânzare pentru o mediană credibilă
                {' '}(<span className="tabular-nums">n={evidence.saleSample}</span>, minim{' '}
                {MIN_MEDIAN_SAMPLE}). Nu afișăm o cifră care ar părea mai precisă decât este.
              </p>
            </div>
          ) : (
            <dl className="mt-4 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-4">
              <EvidenceFigure
                label="Mediană €/m² · vânzare"
                value={`${formatNumber(evidence.medianPricePerSqm)} €/m²`}
                note={`n=${evidence.saleSample} anunțuri · interval ${formatNumber(evidence.pricePerSqmMin ?? 0)}–${formatNumber(evidence.pricePerSqmMax ?? 0)} €/m²${
                  evidence.pricePerSqmQ1 !== null && evidence.pricePerSqmQ3 !== null
                    ? ` · jumătate din anunțuri între ${formatNumber(evidence.pricePerSqmQ1)} și ${formatNumber(evidence.pricePerSqmQ3)} €/m²`
                    : ''
                }`}
              />
              <EvidenceFigure
                label="Preț median · vânzare"
                value={evidence.medianSalePrice !== null ? formatPrice(evidence.medianSalePrice) : '—'}
                note={`n=${evidence.saleSample} anunțuri`}
              />
              <EvidenceFigure
                label="Suprafață mediană"
                value={evidence.medianAreaSqm !== null ? `${formatNumber(evidence.medianAreaSqm)} m²` : '—'}
                note="Anunțuri de vânzare din eșantion"
              />
              <EvidenceFigure
                label="Chirie mediană"
                value={evidence.medianRent !== null ? `${formatPrice(evidence.medianRent)}/lună` : '—'}
                note={
                  evidence.medianRent !== null
                    ? `n=${evidence.rentSample} anunțuri de închiriere`
                    : `n=${evidence.rentSample} anunțuri de închiriere — prea puține pentru mediană`
                }
              />
            </dl>
          )}

          {evidence.realListings > 0 && (
            <div className="mt-6 grid gap-x-8 gap-y-6 border-t border-border pt-6 md:grid-cols-3">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Inventar (anunțuri reale)
                </h3>
                <ul className="mt-3 space-y-1 text-sm tabular-nums">
                  <li>Vânzare: {evidence.saleCount}</li>
                  <li>Închiriere: {evidence.rentCount}</li>
                  <li>Adăugate în ultimele 30 de zile: {evidence.addedLast30Days}</li>
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Tipuri de proprietate
                </h3>
                <ul className="mt-3 space-y-1 text-sm tabular-nums">
                  {evidence.byType.map((row) => (
                    <li key={row.label}>{row.label}: {row.count}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Camere
                </h3>
                <ul className="mt-3 space-y-1 text-sm tabular-nums">
                  {evidence.byRooms.length > 0 ? (
                    evidence.byRooms.map((row) => (
                      <li key={row.label}>{row.label}: {row.count}</li>
                    ))
                  ) : (
                    <li className="text-muted-foreground">Fără date despre camere</li>
                  )}
                </ul>
              </div>
            </div>
          )}
        </section>

        {(zone.avgPriceSqm || zone.demand) && (
          <section aria-labelledby="orientativ" className="mt-10 rounded-lg border border-dashed border-border bg-muted/40 p-5">
            <h2 id="orientativ" className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Referință orientativă — fără sursă verificată
            </h2>
            <div className="mt-3 flex flex-wrap gap-x-10 gap-y-3 text-sm">
              {zone.avgPriceSqm && (
                <p>
                  Preț mediu orientativ:{' '}
                  <span className="font-semibold tabular-nums">{formatNumber(zone.avgPriceSqm)} €/m²</span>
                </p>
              )}
              {zone.demand && (
                <p>
                  Cerere (apreciere editorială): <span className="font-semibold">{zone.demand}</span>
                </p>
              )}
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Aceste valori nu sunt calculate din anunțuri și nu au încă o sursă sau o dată
              verificabilă. Folosește-le doar ca reper grosier, separat de cifrele calculate mai sus.
            </p>
          </section>
        )}

        <section aria-labelledby="potrivita" className="mt-10 grid gap-8 md:grid-cols-2">
          <div>
            <h2 id="potrivita" className="font-display text-xl font-medium tracking-tight">
              Pentru cine e potrivită
            </h2>
            {popularFor.length > 0 ? (
              <>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {popularFor.map((item) => (
                    <li key={item}>
                      <Badge variant="secondary">{item}</Badge>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                  Profil editorial al zonei, nu date măsurate. Transportul, școlile și parcurile
                  cartografiate sunt mai jos, din OpenStreetMap.
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Nu avem încă un profil editorial documentat pentru această zonă.
              </p>
            )}
          </div>
          <div>
            <h2 className="font-display text-xl font-medium tracking-tight">Compromisuri</h2>
            {compromisuri.length > 0 ? (
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6">
                {compromisuri.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Din datele disponibile nu rezultă compromisuri documentate pentru această zonă.
                Verifică anunțurile concrete și vizitează zona la ore diferite.
              </p>
            )}
          </div>
        </section>

        <section aria-labelledby="imprejurimi" className="mt-12">
          <p className="eyebrow">Împrejurimi · OpenStreetMap</p>
          <h2 id="imprejurimi" className="mt-2 font-display text-2xl font-medium tracking-tight">
            Transport, școli și parcuri lângă anunțurile din {zone.name}
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            Zonele nu au un contur oficial în platformă, așa că punctul de referință este centrul
            anunțurilor reale din zonă, nu un centru inventat al cartierului.
          </p>
          <div className="mt-6">
            <OsmNearby
              endpoint={`/api/zones/${encodeURIComponent(zone.slug)}/osm`}
              basisLabel="față de centrul anunțurilor din zonă"
            />
          </div>
        </section>

        <section aria-labelledby="anunturi-zona" className="mt-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Anunțuri</p>
              <h2 id="anunturi-zona" className="mt-2 font-display text-2xl font-medium tracking-tight">
                Proprietăți în {zone.name}
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <a href={buildCatalogUrl({ selectedZone: zone.name })}>Toate anunțurile din zonă</a>
              </Button>
              <Button variant="outline" asChild>
                <a href={buildCatalogUrl({ selectedZone: zone.name, splitViewMode: true })}>
                  Vezi pe hartă
                </a>
              </Button>
            </div>
          </div>

          {zoneListings.length > 0 ? (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {zoneListings.slice(0, 6).map((property) => (
                <PropertyCard key={property.id} property={property} />
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-lg border border-dashed border-border bg-card p-5">
              <p className="text-sm leading-6">
                Niciun anunț activ în {zone.name} momentan.{' '}
                <a className="font-medium text-primary underline-offset-4 hover:underline" href="/proprietati">
                  Vezi toate proprietățile
                </a>{' '}
                sau salvează o căutare pentru zonă.
              </p>
            </div>
          )}
        </section>

        <footer className="mt-12 border-t border-border pt-6 text-xs leading-5 text-muted-foreground">
          <p>
            Metodă: mediana este calculată din prețurile cerute în anunțurile active de vânzare
            (EUR, suprafață cunoscută), excluzând anunțurile demo; nu este o evaluare ANEVAR și
            nu reflectă prețuri de tranzacționare. Detalii în{' '}
            <a className="font-medium text-primary underline-offset-4 hover:underline" href="/analiza-piata">
              analiza pieței
            </a>
            .
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => navigateTo('zone')}>
              Toate zonele
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigateTo('analiza')}>
              Analiza pieței
            </Button>
          </div>
        </footer>
      </PageContainer>
    </>
  )
}
