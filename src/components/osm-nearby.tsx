'use client'

import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { formatDistanceM, nearestTransit, osmCategoryLabel, type OsmNearbyResult } from '@/lib/osm-nearby'
import type { Locale } from '@/lib/i18n'

/**
 * OpenStreetMap surroundings (Phase 5 slice 7) — shared by the zone
 * page (reference: median position of the zone's real listings) and
 * the listing page (reference: the listing's published position).
 * Every non-ok state is explicit; nothing is simulated.
 * English labels added Phase 10 slice 2; place names stay as mapped.
 */

interface OsmResponse {
  status: 'ok' | 'insufficient_listings' | 'unavailable' | 'demo' | 'no_coordinates' | 'not_found' | 'zone_not_found'
  coordinatedListings?: number
  minimumListings?: number
  fetchedAt?: string
  result?: OsmNearbyResult
}

const STRINGS: Record<Locale, {
  loading: string
  unavailable: string
  retry: string
  insufficient: (n: number, min: number) => string
  demo: string
  noCoordinates: string
  notAvailable: string
  namedPoint: string
  namedPoints: string
  noneMapped: string
  moreInRadius: (count: number) => string
  source: (radiusKm: string, basisLabel: string) => string
  reference: (n: number) => string
  fetched: (date: string) => string
  dateLocale: string
}> = {
  ro: {
    loading: 'Se încarcă împrejurimile din OpenStreetMap…',
    unavailable: 'Datele OpenStreetMap nu au putut fi încărcate acum. Restul paginii nu este afectat.',
    retry: 'Reîncearcă',
    insufficient: (n, min) =>
      `Prea puține anunțuri reale cu poziție publicată în zonă (n=${n}, minim ${min}) pentru un punct de referință credibil. Nu inventăm un centru al zonei, așa că împrejurimile apar când oferta reală crește.`,
    demo: 'Anunț demonstrativ — nu afișăm împrejurimi pentru o poziție demonstrativă.',
    noCoordinates:
      'Poziția exactă nu este publicată, așa că nu putem calcula împrejurimile. Agentul o confirmă înainte de vizionare.',
    notAvailable: 'Împrejurimile nu sunt disponibile pentru această pagină.',
    namedPoint: 'punct cu nume',
    namedPoints: 'puncte cu nume',
    noneMapped:
      'Niciun punct cu nume cartografiat în rază. OpenStreetMap poate fi incomplet — absența de aici nu înseamnă absență în realitate.',
    moreInRadius: (count) => `+ încă ${count} în rază`,
    source: (radiusKm, basisLabel) =>
      `Sursă: OpenStreetMap (Overpass), puncte cu nume în rază de ${radiusKm} km. Distanțele sunt în linie dreaptă ${basisLabel} — nu sunt timpi de mers, iar traseul real poate fi mai lung.`,
    reference: (n) =>
      `Punctul de referință este poziția mediană a anunțurilor reale cu coordonate din zonă (n=${n}).`,
    fetched: (date) => `Date preluate la ${date}.`,
    dateLocale: 'ro-RO',
  },
  en: {
    loading: 'Loading surroundings from OpenStreetMap…',
    unavailable: 'OpenStreetMap data could not be loaded right now. The rest of the page is unaffected.',
    retry: 'Try again',
    insufficient: (n, min) =>
      `Too few real listings with a published position in this zone (n=${n}, minimum ${min}) for a credible reference point. We do not invent a zone centre, so surroundings appear once real supply grows.`,
    demo: 'Demonstration listing — we do not show surroundings for a demonstration position.',
    noCoordinates:
      'The exact position is not published, so surroundings cannot be computed. The agent confirms it before a viewing.',
    notAvailable: 'Surroundings are not available for this page.',
    namedPoint: 'named point',
    namedPoints: 'named points',
    noneMapped:
      'No named point mapped within the radius. OpenStreetMap can be incomplete — absence here does not mean absence in reality.',
    moreInRadius: (count) => `+ ${count} more within the radius`,
    source: (radiusKm, basisLabel) =>
      `Source: OpenStreetMap (Overpass), named points within ${radiusKm} km. Distances are straight-line ${basisLabel} — not walking times, and the real route can be longer.`,
    reference: (n) =>
      `The reference point is the median position of the zone's real listings with coordinates (n=${n}).`,
    fetched: (date) => `Data fetched on ${date}.`,
    dateLocale: 'en-GB',
  },
}

export function OsmNearby({
  endpoint,
  basisLabel,
  locale = 'ro',
}: {
  endpoint: string
  /** e.g. "față de centrul anunțurilor din zonă" — completes "distanțe în linie dreaptă …". */
  basisLabel: string
  locale?: Locale
}) {
  const s = STRINGS[locale]
  const query = useQuery({
    queryKey: ['osm-nearby', endpoint],
    queryFn: async (): Promise<OsmResponse> => {
      const response = await fetch(endpoint)
      if (!response.ok && response.status !== 404) {
        return { status: 'unavailable' }
      }
      return (await response.json()) as OsmResponse
    },
    staleTime: 60 * 60 * 1000,
    retry: false,
  })

  if (query.isLoading) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        {s.loading}
      </p>
    )
  }

  const data = query.data
  if (!data || data.status === 'unavailable' || query.isError) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-5">
        <p className="text-sm leading-6">{s.unavailable}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void query.refetch()}>
          {s.retry}
        </Button>
      </div>
    )
  }

  if (data.status === 'insufficient_listings') {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-5">
        <p className="text-sm leading-6">
          {s.insufficient(data.coordinatedListings ?? 0, data.minimumListings ?? 3)}
        </p>
      </div>
    )
  }

  if (data.status === 'demo' || data.status === 'no_coordinates') {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        {data.status === 'demo' ? s.demo : s.noCoordinates}
      </p>
    )
  }

  if (data.status !== 'ok' || !data.result) {
    return <p className="text-sm leading-6 text-muted-foreground">{s.notAvailable}</p>
  }

  const { result } = data
  const fetchedDate = data.fetchedAt
    ? new Date(data.fetchedAt).toLocaleDateString(s.dateLocale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : null

  const transit = nearestTransit(result)
  return (
    <div>
      <div className="mb-6 rounded-lg border border-border bg-card p-4">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {locale === 'en' ? 'Nearest transit (straight-line)' : 'Transport public cel mai apropiat (linie dreaptă)'}
        </h3>
        <ul className="mt-2 space-y-1.5 text-sm">
          {transit.map((mode) => (
            <li key={mode.key} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span>
                <span className="font-medium">{osmCategoryLabel(mode.key, locale)}:</span>{' '}
                {mode.place ? (
                  <>
                    {mode.place.name}
                    {mode.place.lines && (
                      <span className="text-muted-foreground"> · {locale === 'en' ? 'lines' : 'linii'} {mode.place.lines}</span>
                    )}
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    {locale === 'en' ? 'none mapped within the radius' : 'nimic cartografiat în rază'}
                  </span>
                )}
              </span>
              {mode.place && (
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatDistanceM(mode.place.distanceM)}</span>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          {locale === 'en'
            ? 'Straight-line distances to named OpenStreetMap stops — not walking or travel times.'
            : 'Distanțe în linie dreaptă până la stații cu nume din OpenStreetMap — nu sunt timpi de mers sau de călătorie.'}
        </p>
      </div>
      <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {result.categories.map((category) => (
          <div key={category.key} className="border-t border-border pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {osmCategoryLabel(category.key, locale)}
              {' · '}
              <span className="tabular-nums">{category.count}</span>{' '}
              {category.count === 1 ? s.namedPoint : s.namedPoints}
            </h3>
            {category.count === 0 ? (
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{s.noneMapped}</p>
            ) : (
              <ul className="mt-3 space-y-1.5 text-sm">
                {category.nearest.map((place) => (
                  <li key={place.name} className="flex items-baseline justify-between gap-3">
                    <span>{place.name}{place.lines && <span className="text-muted-foreground"> · {place.lines}</span>}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatDistanceM(place.distanceM)}
                    </span>
                  </li>
                ))}
                {category.count > category.nearest.length && (
                  <li className="text-xs text-muted-foreground">
                    {s.moreInRadius(category.count - category.nearest.length)}
                  </li>
                )}
              </ul>
            )}
          </div>
        ))}
      </div>
      <p className="mt-6 text-xs leading-5 text-muted-foreground">
        {s.source(
          (result.radiusM / 1000).toLocaleString(s.dateLocale, { maximumFractionDigits: 1 }),
          basisLabel,
        )}{' '}
        {data.coordinatedListings !== undefined && <>{s.reference(data.coordinatedListings)} </>}
        {fetchedDate && <>{s.fetched(fetchedDate)} </>}©{' '}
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
    </div>
  )
}
