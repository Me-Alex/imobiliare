'use client'

import { useMemo, useState } from 'react'
import { buildMapListAlternative, type MapListProperty } from '@/lib/accessibility'
import { normalizeRadius, type MapRadius } from '@/lib/map-area'
import { formatPrice } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const RADIUS_OPTIONS_KM = [1, 2, 3, 5] as const

interface MapListAlternativeProps {
  properties: MapListProperty[]
  highlightedId?: string | null
  onSelect?: (id: string) => void
  /** Catalog zone filter ('' = all zones), same filter the map obeys. */
  zoneFilter?: string
  onZoneFilterChange?: (zone: string) => void
  radius?: MapRadius | null
  onRadiusChange?: (radius: MapRadius | null) => void
}

/**
 * Keyboard/text equivalent of the catalog map (Phase 28).
 *
 * Everything the map offers for *filtering and selection* is here as
 * native controls: filter by zone (the catalog's own zone filter),
 * search the plotted listings, select one (same highlight/scroll as
 * a pin click), open its details, or centre the radius filter on a
 * listing with a chosen distance — the keyboard equivalent of
 * clicking a radius centre. Freehand polygon drawing remains
 * pointer-only; that limit is stated, not papered over.
 */
export function MapListAlternative({
  properties,
  highlightedId = null,
  onSelect,
  zoneFilter = '',
  onZoneFilterChange,
  radius = null,
  onRadiusChange,
}: MapListAlternativeProps) {
  const [query, setQuery] = useState('')
  const [radiusKm, setRadiusKm] = useState<number>(radius?.km ?? 2)
  const list = useMemo(
    () => buildMapListAlternative(properties, { query, limit: 50 }),
    [properties, query],
  )

  return (
    <details className="border-t px-3 py-2">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
        Alternativă text a hărții ({properties.length}{' '}
        {properties.length === 1 ? 'proprietate' : 'proprietăți'}) — filtrare și selecție de la
        tastatură
      </summary>
      <div className="space-y-3 pb-2">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Aceleași proprietăți ca pe hartă, ca listă. Poți filtra după zonă, căuta, selecta o
          proprietate sau centra filtrul de rază pe ea. Desenarea liberă a unei zone rămâne doar
          cu mouse-ul sau atingerea; echivalentele de la tastatură sunt zona, raza și căutarea în
          zona vizibilă.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          {onZoneFilterChange && (
            <div className="space-y-1">
              <label htmlFor="map-list-zone" className="block text-xs font-medium">
                Zonă (filtrul catalogului)
              </label>
              <select
                id="map-list-zone"
                value={zoneFilter}
                onChange={(event) => onZoneFilterChange(event.target.value)}
                className="h-11 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Toate zonele</option>
                {list.zones.map(({ zone, count }) => (
                  <option key={zone} value={zone}>
                    {zone} ({count})
                  </option>
                ))}
                {zoneFilter && !list.zones.some(({ zone }) => zone === zoneFilter) && (
                  <option value={zoneFilter}>{zoneFilter}</option>
                )}
              </select>
            </div>
          )}
          <div className="min-w-48 flex-1 space-y-1">
            <label htmlFor="map-list-search" className="block text-xs font-medium">
              Caută în listă (titlu sau zonă)
            </label>
            <Input
              id="map-list-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ex. Floreasca"
              className="h-11"
            />
          </div>
          {onRadiusChange && (
            <fieldset className="space-y-1">
              <legend className="text-xs font-medium">Raza la centrare</legend>
              <div className="flex gap-1">
                {RADIUS_OPTIONS_KM.map((km) => (
                  <Button
                    key={km}
                    type="button"
                    size="sm"
                    variant={radiusKm === km ? 'default' : 'outline'}
                    aria-pressed={radiusKm === km}
                    aria-label={`Rază de ${km} kilometri la centrare`}
                    onClick={() => setRadiusKm(km)}
                    className="tabular-nums"
                  >
                    {km} km
                  </Button>
                ))}
              </div>
            </fieldset>
          )}
        </div>

        <p role="status" className="text-xs text-muted-foreground">
          {list.totalMatches === 0
            ? 'Nicio proprietate nu corespunde căutării în listă.'
            : `Arăt ${list.entries.length} din ${list.totalMatches} proprietăți.`}
          {list.withoutCoordinates > 0 &&
            ` ${list.withoutCoordinates} fără coordonate apar doar în listă, nu pe hartă.`}
        </p>

        <ul className="divide-y">
          {list.entries.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{entry.title}</span>
                {entry.isDemo && <span className="ml-1.5 text-xs font-semibold">Demo</span>}
                <span className="block text-xs text-muted-foreground">
                  {entry.zone} ·{' '}
                  <span className="tabular-nums">{formatPrice(entry.price, entry.currency)}</span>
                  {!entry.coordinates && ' · fără coordonate (doar în listă)'}
                </span>
              </span>
              {onSelect && (
                <Button
                  type="button"
                  size="sm"
                  variant={highlightedId === entry.id ? 'default' : 'outline'}
                  aria-pressed={highlightedId === entry.id}
                  onClick={() => onSelect(entry.id)}
                >
                  Selectează
                </Button>
              )}
              {onRadiusChange && entry.coordinates && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`Centrează raza de ${radiusKm} kilometri pe ${entry.title}`}
                  onClick={() =>
                    onRadiusChange(
                      normalizeRadius({ lat: entry.coordinates!.lat, lng: entry.coordinates!.lng, km: radiusKm }),
                    )
                  }
                >
                  Rază de aici
                </Button>
              )}
              <a
                href={`/proprietati/${encodeURIComponent(entry.slug)}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
              >
                Detalii
              </a>
            </li>
          ))}
        </ul>
        {radius && onRadiusChange && (
          <Button type="button" size="sm" variant="outline" onClick={() => onRadiusChange(null)}>
            Șterge filtrul de rază ({radius.km} km)
          </Button>
        )}
      </div>
    </details>
  )
}
