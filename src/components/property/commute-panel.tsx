'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Car, Loader2, MapPin, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  applyCommute, commuteFilterDescription, commuteSortDescription,
  commuteSortModeForSort, formatCommute, parseDestinationParam,
  COMMUTE_MAX_ORIGINS, COMMUTE_SORT_LABELS,
  type CommuteFilterMode, type CommutePoint, type CommuteResult,
  type CommuteSortMode,
} from '@/lib/commute'
import type { Property } from '@/lib/types'

export type CommuteStatus = 'idle' | 'loading' | 'ready' | 'unavailable'

/**
 * Fetch driving times for real, coordinated listings (capped). Phase 58:
 * the optional second destination is a second column of the same server
 * table call, so it costs no extra upstream request. `results2` is null
 * when no second destination is set (not an empty map), so callers can
 * tell "no second destination" from "no times for it".
 */
export function useCommuteResults(
  properties: Property[],
  destination: CommutePoint | null,
  destination2: CommutePoint | null = null,
): {
  results: Map<string, CommuteResult>
  results2: Map<string, CommuteResult> | null
  status: CommuteStatus
  evaluated: number
  eligible: number
} {
  const [results, setResults] = useState<Map<string, CommuteResult>>(new Map())
  const [results2, setResults2] = useState<Map<string, CommuteResult> | null>(null)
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
      setResults(new Map()); setResults2(null); setStatus('idle'); return
    }
    const requestId = ++requestRef.current
    setStatus('loading')
    fetch('/api/commute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destination, destination2, origins }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status))
        const data = await res.json() as { results: CommuteResult[]; results2?: CommuteResult[] }
        if (requestRef.current !== requestId) return
        setResults(new Map(data.results.map((r) => [r.id, r])))
        setResults2(destination2 && data.results2
          ? new Map(data.results2.map((r) => [r.id, r]))
          : null)
        setStatus('ready')
      })
      .catch(() => {
        if (requestRef.current !== requestId) return
        setResults(new Map()); setResults2(null); setStatus('unavailable')
      })
    // originsKey captures origin identity; coords follow the listing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination, destination2, originsKey])

  return { results, results2, status, evaluated: origins.length, eligible }
}

export { applyCommute, formatCommute }

const MAX_OPTIONS = [10, 15, 20, 30, 45, 60]
const SUM_MAX_OPTIONS = [20, 30, 45, 60, 90, 120]
const SORT_VALUES: Record<CommuteSortMode, string> = {
  first: 'commuteAsc',
  second: 'commute2Asc',
  sum: 'commuteSumAsc',
  max: 'commuteMaxAsc',
}

function DestinationCoordsForm({ id, label, submitLabel, onSubmit }: {
  id: string
  label: string
  submitLabel: string
  onSubmit: (point: CommutePoint) => void
}) {
  const [coords, setCoords] = useState('')
  const [coordsError, setCoordsError] = useState(false)
  const applyCoords = () => {
    const point = parseDestinationParam(coords.replace(/\s+/g, ''))
    if (!point) { setCoordsError(true); return }
    setCoordsError(false)
    onSubmit(point)
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => { e.preventDefault(); applyCoords() }}
    >
      <label className="text-sm text-muted-foreground" htmlFor={id}>{label}</label>
      <Input
        id={id} value={coords} onChange={(e) => setCoords(e.target.value)}
        placeholder="44.4268, 26.1025" className="w-44" inputMode="decimal"
        aria-invalid={coordsError}
      />
      <Button type="submit" size="sm" variant="outline">{submitLabel}</Button>
      {coordsError && <span role="alert" className="text-sm text-destructive">Coordonate invalide (lat, lng).</span>}
    </form>
  )
}

interface CommutePanelProps {
  destination: CommutePoint | null
  onDestinationChange: (d: CommutePoint | null) => void
  destination2: CommutePoint | null
  onDestination2Change: (d: CommutePoint | null) => void
  maxMinutes: number | null
  onMaxMinutesChange: (m: number | null) => void
  maxMinutes2: number | null
  onMaxMinutes2Change: (m: number | null) => void
  filterMode: CommuteFilterMode
  onFilterModeChange: (mode: CommuteFilterMode) => void
  /** Catalog sort value; commute sorts are chosen here, not in the sort select. */
  sort: string
  onSortChange: (sort: string) => void
  status: CommuteStatus
  evaluated: number
  eligible: number
  total: number
}

export function CommutePanel(props: CommutePanelProps) {
  const { destination, destination2, filterMode, status } = props
  useEffect(() => { saveDestinations(destination, destination2) }, [destination, destination2])

  const sortMode = commuteSortModeForSort(props.sort)
  const filterDescription = commuteFilterDescription(
    destination2 !== null, filterMode, props.maxMinutes, props.maxMinutes2,
  )
  const maxOptions = filterMode === 'sum' && destination2 ? SUM_MAX_OPTIONS : MAX_OPTIONS

  const destinationRow = (
    label: string,
    point: CommutePoint,
    maxMinutes: number | null,
    onMaxMinutesChange: ((m: number | null) => void) | null,
    maxLabel: string,
    onClear: () => void,
    clearLabel: string,
  ) => (
    <div className="flex flex-wrap items-center gap-3">
      <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
        <MapPin className="h-3.5 w-3.5" aria-hidden />
        {label}: {point.lat}, {point.lng}
      </span>
      {onMaxMinutesChange && (
        <label className="text-sm">
          {maxLabel}{' '}
          <select
            className="rounded-md border bg-background px-2 py-1"
            value={maxMinutes ?? ''}
            onChange={(e) => onMaxMinutesChange(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">fără limită</option>
            {maxOptions.map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
      )}
      <Button variant="ghost" size="sm" onClick={onClear}>
        <X className="h-4 w-4" aria-hidden /> {clearLabel}
      </Button>
    </div>
  )

  return (
    <section aria-label="Timp de drum cu mașina" className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Car className="h-4 w-4" aria-hidden /> Timp de drum cu mașina
        </h2>
        {!destination && (
          <DestinationCoordsForm
            id="commute-coords"
            label="Alege destinația pe hartă („Destinație 1”) sau introdu coordonate:"
            submitLabel="Setează"
            onSubmit={props.onDestinationChange}
          />
        )}
      </div>

      {destination && (
        <div className="mt-2 space-y-2">
          {destinationRow(
            destination2 ? 'Destinația 1' : 'Destinație',
            destination,
            props.maxMinutes,
            props.onMaxMinutesChange,
            filterMode === 'sum' && destination2 ? 'Total maxim (suma)' : 'Maxim',
            () => props.onDestinationChange(null),
            destination2 ? 'Șterge destinația 1' : 'Șterge destinația',
          )}
          {destination2 && (
            <p className="text-xs text-muted-foreground">
              Dacă ștergi destinația 1, destinația 2 devine destinația 1.
            </p>
          )}
          {destination2 ? (
            destinationRow(
              'Destinația 2',
              destination2,
              props.maxMinutes2,
              // In sum mode the single total cap above applies; a second
              // per-leg cap would be ambiguous, so it is not offered.
              filterMode === 'sum' ? null : props.onMaxMinutes2Change,
              'Maxim',
              () => props.onDestination2Change(null),
              'Șterge destinația 2',
            )
          ) : (
            <DestinationCoordsForm
              id="commute-coords-2"
              label="A doua destinație (opțional, de ex. birou + școală) — pe hartă („Destinație 2”) sau coordonate:"
              submitLabel="Adaugă"
              onSubmit={props.onDestination2Change}
            />
          )}

          {destination2 && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm">
                Filtru combinat{' '}
                <select
                  className="rounded-md border bg-background px-2 py-1"
                  value={filterMode}
                  onChange={(e) => props.onFilterModeChange(e.target.value === 'sum' ? 'sum' : 'each')}
                >
                  <option value="each">fiecare destinație în limita ei</option>
                  <option value="sum">suma celor două drumuri în limita totală</option>
                </select>
              </label>
              <span className="text-xs text-muted-foreground">
                „Cel mai lung drum ≤ X” ar însemna același lucru ca „fiecare ≤ X”,
                de aceea e opțiune de sortare, nu de filtru.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm">
              Sortare după timp{' '}
              <select
                className="rounded-md border bg-background px-2 py-1"
                value={sortMode ? SORT_VALUES[sortMode] : ''}
                onChange={(e) => props.onSortChange(e.target.value)}
              >
                <option value="">fără sortare după timp</option>
                <option value="commuteAsc">{destination2 ? COMMUTE_SORT_LABELS.first : 'timpul de drum'}</option>
                {destination2 && <option value="commute2Asc">{COMMUTE_SORT_LABELS.second}</option>}
                {destination2 && <option value="commuteSumAsc">{COMMUTE_SORT_LABELS.sum}</option>}
                {destination2 && <option value="commuteMaxAsc">{COMMUTE_SORT_LABELS.max}</option>}
              </select>
            </label>
          </div>

          {(filterDescription || sortMode) && (
            <p role="status" className="text-xs text-muted-foreground">
              {filterDescription}
              {filterDescription && sortMode ? ' ' : ''}
              {sortMode ? commuteSortDescription(sortMode) : ''}
            </p>
          )}
        </div>
      )}

      {destination && (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {status === 'loading' && <><Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden />Calculăm timpii de drum…</>}
          {status === 'unavailable' && 'Timpii de drum nu sunt disponibili momentan; lista rămâne nefiltrată după timp.'}
          {status === 'ready' && (
            <>Calculat pentru {props.evaluated} din {props.total} anunțuri
            {destination2 ? ', pentru ambele destinații într-un singur calcul' : ''}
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
const DESTINATION2_STORAGE_KEY = 'hqs-commute-destination-2'

export function loadSavedDestinations(): { first: CommutePoint | null; second: CommutePoint | null } {
  try {
    const raw = window.localStorage.getItem(DESTINATION_STORAGE_KEY)
    const raw2 = window.localStorage.getItem(DESTINATION2_STORAGE_KEY)
    const first = raw ? parseDestinationParam(raw) : null
    // A saved second destination without a first is meaningless; drop it.
    const second = first && raw2 ? parseDestinationParam(raw2) : null
    return { first, second }
  } catch { return { first: null, second: null } }
}

export function loadSavedDestination(): CommutePoint | null {
  return loadSavedDestinations().first
}

export function saveDestinations(
  destination: CommutePoint | null,
  destination2: CommutePoint | null,
): void {
  try {
    if (destination) window.localStorage.setItem(DESTINATION_STORAGE_KEY, `${destination.lat},${destination.lng}`)
    else window.localStorage.removeItem(DESTINATION_STORAGE_KEY)
    if (destination && destination2) window.localStorage.setItem(DESTINATION2_STORAGE_KEY, `${destination2.lat},${destination2.lng}`)
    else window.localStorage.removeItem(DESTINATION2_STORAGE_KEY)
  } catch { /* storage unavailable: destinations stay in URL/store */ }
}

export function saveDestination(destination: CommutePoint | null): void {
  saveDestinations(destination, null)
}

/** Detail-page commute to the saved destination(s) (store or localStorage). */
export function CommuteDetail({ property, destination, destination2 = null }: {
  property: Property
  destination: CommutePoint | null
  destination2?: CommutePoint | null
}) {
  const [saved] = useState<{ first: CommutePoint | null; second: CommutePoint | null }>(() =>
    typeof window === 'undefined' ? { first: null, second: null } : loadSavedDestinations())
  const effective = destination ?? saved.first
  const effective2 = destination ? destination2 : saved.second
  const properties = useMemo(() => [property], [property])
  const { results, results2, status } = useCommuteResults(properties, effective, effective2)

  if (property.isDemo) {
    return <p className="text-sm text-muted-foreground">Anunț Demo — nu calculăm timp de drum pentru anunțuri demonstrative.</p>
  }
  if (typeof property.lat !== 'number' || typeof property.lng !== 'number') {
    return <p className="text-sm text-muted-foreground">Anunțul nu are coordonate publicate, deci timpul de drum nu poate fi calculat.</p>
  }
  if (!effective) {
    return (
      <p className="text-sm text-muted-foreground">
        Setează o destinație în catalog (panoul „Timp de drum cu mașina” sau butonul
        „Destinație 1” de pe hartă) și timpul cu mașina până acolo apare aici.
        Poți adăuga și o a doua destinație.
      </p>
    )
  }
  const legs: Array<{
    label: string
    point: CommutePoint
    result: CommuteResult | undefined
  }> = [
    { label: effective2 ? 'Destinația 1' : 'Destinația salvată', point: effective, result: results.get(property.id) },
    ...(effective2
      ? [{ label: 'Destinația 2', point: effective2, result: results2?.get(property.id) }]
      : []),
  ]
  return (
    <div className="text-sm">
      <div role="status" className="space-y-1">
        {legs.map((leg) => {
          const label = leg.result ? formatCommute(leg.result) : null
          return (
            <p key={leg.label}>
              {leg.label} ({leg.point.lat}, {leg.point.lng}):{' '}
              {status === 'loading' && 'calculăm timpul de drum…'}
              {status === 'unavailable' && 'timpul de drum nu este disponibil momentan.'}
              {status === 'ready' && (label
                ? <><strong>{label}</strong> cu mașina.</>
                : 'nu s-a găsit o rută rutieră până aici.')}
            </p>
          )
        })}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Estimare fără trafic, pe rețeaua rutieră OpenStreetMap (OSRM). Nu include
        transport public, mers pe jos sau bicicletă. © OpenStreetMap contributors.
      </p>
    </div>
  )
}
