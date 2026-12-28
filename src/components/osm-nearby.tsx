'use client'

import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { formatDistanceM, type OsmNearbyResult } from '@/lib/osm-nearby'

/**
 * OpenStreetMap surroundings (Phase 5 slice 7) — shared by the zone
 * page (reference: median position of the zone's real listings) and
 * the listing page (reference: the listing's published position).
 * Every non-ok state is explicit; nothing is simulated.
 */

interface OsmResponse {
  status: 'ok' | 'insufficient_listings' | 'unavailable' | 'demo' | 'no_coordinates' | 'not_found' | 'zone_not_found'
  coordinatedListings?: number
  minimumListings?: number
  fetchedAt?: string
  result?: OsmNearbyResult
}

export function OsmNearby({
  endpoint,
  basisLabel,
}: {
  endpoint: string
  /** e.g. "față de centrul anunțurilor din zonă" — completes "distanțe în linie dreaptă …". */
  basisLabel: string
}) {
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
        Se încarcă împrejurimile din OpenStreetMap…
      </p>
    )
  }

  const data = query.data
  if (!data || data.status === 'unavailable' || query.isError) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-5">
        <p className="text-sm leading-6">
          Datele OpenStreetMap nu au putut fi încărcate acum. Restul paginii nu este afectat.
        </p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void query.refetch()}>
          Reîncearcă
        </Button>
      </div>
    )
  }

  if (data.status === 'insufficient_listings') {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-5">
        <p className="text-sm leading-6">
          Prea puține anunțuri reale cu poziție publicată în zonă
          {' '}(<span className="tabular-nums">n={data.coordinatedListings ?? 0}</span>, minim{' '}
          {data.minimumListings ?? 3}) pentru un punct de referință credibil. Nu inventăm un
          centru al zonei, așa că împrejurimile apar când oferta reală crește.
        </p>
      </div>
    )
  }

  if (data.status === 'demo' || data.status === 'no_coordinates') {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        {data.status === 'demo'
          ? 'Anunț demonstrativ — nu afișăm împrejurimi pentru o poziție demonstrativă.'
          : 'Poziția exactă nu este publicată, așa că nu putem calcula împrejurimile. Agentul o confirmă înainte de vizionare.'}
      </p>
    )
  }

  if (data.status !== 'ok' || !data.result) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        Împrejurimile nu sunt disponibile pentru această pagină.
      </p>
    )
  }

  const { result } = data
  const fetchedDate = data.fetchedAt
    ? new Date(data.fetchedAt).toLocaleDateString('ro-RO', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : null

  return (
    <div>
      <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {result.categories.map((category) => (
          <div key={category.key} className="border-t border-border pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {category.label}
              {' · '}
              <span className="tabular-nums">{category.count}</span>
              {category.count === 1 ? ' punct cu nume' : ' puncte cu nume'}
            </h3>
            {category.count === 0 ? (
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Niciun punct cu nume cartografiat în rază. OpenStreetMap poate fi incomplet —
                absența de aici nu înseamnă absență în realitate.
              </p>
            ) : (
              <ul className="mt-3 space-y-1.5 text-sm">
                {category.nearest.map((place) => (
                  <li key={place.name} className="flex items-baseline justify-between gap-3">
                    <span>{place.name}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatDistanceM(place.distanceM)}
                    </span>
                  </li>
                ))}
                {category.count > category.nearest.length && (
                  <li className="text-xs text-muted-foreground">
                    + încă {category.count - category.nearest.length} în rază
                  </li>
                )}
              </ul>
            )}
          </div>
        ))}
      </div>
      <p className="mt-6 text-xs leading-5 text-muted-foreground">
        Sursă: OpenStreetMap (Overpass), puncte cu nume în rază de{' '}
        {(result.radiusM / 1000).toLocaleString('ro-RO', { maximumFractionDigits: 1 })} km.
        Distanțele sunt în linie dreaptă {basisLabel} — nu sunt timpi de mers, iar traseul real
        poate fi mai lung.
        {data.coordinatedListings !== undefined && (
          <> Punctul de referință este poziția mediană a anunțurilor reale cu coordonate din zonă (n={data.coordinatedListings}).</>
        )}
        {fetchedDate && <> Date preluate la {fetchedDate}.</>}{' '}
        ©{' '}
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
