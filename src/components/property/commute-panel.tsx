'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Car, Loader2, MapPin, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  applyCommute, formatCommute, parseDestinationParam, COMMUTE_MAX_ORIGINS,
  type CommutePoint, type CommuteResult,
} from '@/lib/commute'
import type { Property } from '@/lib/types'

export type CommuteStatus = 'idle' | 'loading' | 'ready' | 'unavailable'

/** Fetch driving times for real, coordinated listings (capped). */
export function useCommuteResults(
  properties: Property[],
  destination: CommutePoint | null,
): { results: Map<string, CommuteResult>; status: CommuteStatus; evaluated: number; eligible: number } {
  const [results, setResults] = useState<Map<string, CommuteResult>>(new Map())
  const [status, setStatus] = useState<CommuteStatus>('idle')
  const requestRef = useRef(0)

  const origins = useMemo(() => properties
    .filter((p) => !p.isDemo && typeof p.lat === 'number' && typeof p.lng === 'number')
    .slice(0, COMMUTE_MAX_ORIGINS)
    .map((p) => ({ id: p.id, lat: p.lat as number, lng: p.lng as number })),
  [properties])
  const eligible = useMemo(() => properties
    .filter((p) => !p.isDemo && typeof p.lat === 'number' && typeof p.lng === 'number').length,
  [properties])
  const originsKey = origins.map((o) => o.id).join(',')

  useEffect(() => {
    if (!destination || origins.length === 0) {
      setResults(new Map()); setStatus('idle'); return
    }
    const requestId = ++requestRef.current
    setStatus('loading')
    fetch('/api/commute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destination, origins }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status))
        const data = await res.json() as { results: CommuteResult[] }
        if (requestRef.current !== requestId) return
        setResults(new Map(data.results.map((r) => [r.id, r])))
        setStatus('ready')
      })
      .catch(() => {
        if (requestRef.current !== requestId) return
        setResults(new Map()); setStatus('unavailable')
      })
    // originsKey captures origin identity; coords follow the listing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination, originsKey])

  return { results, status, evaluated: origins.length, eligible }
}

export { applyCommute, formatCommute }

interface CommutePanelProps {
  destination: CommutePoint | null
  onDestinationChange: (d: CommutePoint | null) => void
  maxMinutes: number | null
  onMaxMinutesChange: (m: number | null) => void
  sortByCommute: boolean
  onSortByCommuteChange: (v: boolean) => void
  status: CommuteStatus
  evaluated: number
  eligible: number
  total: number
}

export function CommutePanel(props: CommutePanelProps) {
  const { destination, status } = props
  useEffect(() => { saveDestination(destination) }, [destination])
  const [coords, setCoords] = useState('')
  const [coordsError, setCoordsError] = useState(false)

  const applyCoords = () => {
    const point = parseDestinationParam(coords.replace(/\s+/g, ''))
    if (!point) { setCoordsError(true); return }
    setCoordsError(false)
    props.onDestinationChange(point)
  }

  return (
    <section aria-label="Timp de drum cu mașina" className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Car className="h-4 w-4" aria-hidden /> Timp de drum cu mașina
        </h2>
        {destination ? (
          <>
            <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
              <MapPin className="h-3.5 w-3.5" aria-hidden />
              Destinație: {destination.lat}, {destination.lng}
            </span>
            <label className="text-sm">
              Maxim{' '}
              <select
                className="rounded-md border bg-background px-2 py-1"
                value={props.maxMinutes ?? ''}
                onChange={(e) => props.onMaxMinutesChange(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">fără limită</option>
                {[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
            </label>
            <Button
              variant={props.sortByCommute ? 'default' : 'outline'} size="sm"
              onClick={() => props.onSortByCommuteChange(!props.sortByCommute)}
              aria-pressed={props.sortByCommute}
            >
              Sortează după timp
            </Button>
            <Button variant="ghost" size="sm" onClick={() => props.onDestinationChange(null)}>
              <X className="h-4 w-4" aria-hidden /> Șterge destinația
            </Button>
          </>
        ) : (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => { e.preventDefault(); applyCoords() }}
          >
            <label className="text-sm text-muted-foreground" htmlFor="commute-coords">
              Alege destinația pe hartă („Destinație") sau introdu coordonate:
            </label>
            <Input
              id="commute-coords" value={coords} onChange={(e) => setCoords(e.target.value)}
              placeholder="44.4268, 26.1025" className="w-44" inputMode="decimal"
              aria-invalid={coordsError}
            />
            <Button type="submit" size="sm" variant="outline">Setează</Button>
            {coordsError && <span role="alert" className="text-sm text-destructive">Coordonate invalide (lat, lng).</span>}
          </form>
        )}
      </div>
      {destination && (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {status === 'loading' && <><Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden />Calculăm timpii de drum…</>}
          {status === 'unavailable' && 'Timpii de drum nu sunt disponibili momentan; lista rămâne nefiltrată după timp.'}
          {status === 'ready' && (
            <>Calculat pentru {props.evaluated} din {props.total} anunțuri
            {props.eligible > props.evaluated ? ` (limită ${COMMUTE_MAX_ORIGINS} pe calcul; restrânge filtrele)` : ''}
            {props.total > props.eligible ? '; anunțurile Demo sau fără coordonate nu au timp de drum' : ''}. </>
          )}
          {' '}Estimare cu mașina, fără trafic, pe rețeaua rutieră OpenStreetMap (OSRM).
          Nu include transport public, mers pe jos sau bicicletă. © OpenStreetMap contributors.
        </p>
      )}
    </section>
  )
}

const DESTINATION_STORAGE_KEY = 'hqs-commute-destination'

export function loadSavedDestination(): CommutePoint | null {
  try {
    const raw = window.localStorage.getItem(DESTINATION_STORAGE_KEY)
    return raw ? parseDestinationParam(raw) : null
  } catch { return null }
}

export function saveDestination(destination: CommutePoint | null): void {
  try {
    if (destination) window.localStorage.setItem(DESTINATION_STORAGE_KEY, `${destination.lat},${destination.lng}`)
    else window.localStorage.removeItem(DESTINATION_STORAGE_KEY)
  } catch { /* storage unavailable: destination stays in URL/store */ }
}

/** Detail-page commute to the saved destination (store or localStorage). */
export function CommuteDetail({ property, destination }: {
  property: Property
  destination: CommutePoint | null
}) {
  const [saved] = useState<CommutePoint | null>(() =>
    typeof window === 'undefined' ? null : loadSavedDestination())
  const effective = destination ?? saved
  const properties = useMemo(() => [property], [property])
  const { results, status } = useCommuteResults(properties, effective)

  if (property.isDemo) {
    return <p className="text-sm text-muted-foreground">Anunț Demo — nu calculăm timp de drum pentru anunțuri demonstrative.</p>
  }
  if (typeof property.lat !== 'number' || typeof property.lng !== 'number') {
    return <p className="text-sm text-muted-foreground">Anunțul nu are coordonate publicate, deci timpul de drum nu poate fi calculat.</p>
  }
  if (!effective) {
    return (
      <p className="text-sm text-muted-foreground">
        Setează o destinație în catalog (panoul „Timp de drum cu mașina" sau butonul
        „Destinație" de pe hartă) și timpul cu mașina până acolo apare aici.
      </p>
    )
  }
  const result = results.get(property.id)
  const label = result ? formatCommute(result) : null
  return (
    <div className="text-sm">
      <p role="status">
        {status === 'loading' && 'Calculăm timpul de drum…'}
        {status === 'unavailable' && 'Timpul de drum nu este disponibil momentan.'}
        {status === 'ready' && (label
          ? <><strong>{label}</strong> cu mașina până la destinația salvată ({effective.lat}, {effective.lng}).</>
          : 'Nu s-a găsit o rută rutieră până la destinația salvată.')}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Estimare fără trafic, pe rețeaua rutieră OpenStreetMap (OSRM). Nu include
        transport public, mers pe jos sau bicicletă. © OpenStreetMap contributors.
      </p>
    </div>
  )
}
