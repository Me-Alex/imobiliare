'use client'
import 'leaflet/dist/leaflet.css'

import { useEffect, useMemo, useRef, useState } from 'react'
import type * as Leaflet from 'leaflet'
import { Car, CircleDashed, Loader2, MapPinOff, Pentagon, Search, Undo2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  boundsEqual,
  countWithoutCoordinates,
  hasCoordinates,
  isSimplePolygon,
  isValidPolygon,
  normalizeBounds,
  normalizePolygon,
  normalizeRadius,
  MAX_POLYGON_VERTICES,
  type MapBounds,
  type MapPolygon,
  type MapRadius,
} from '@/lib/map-area'
import { clusterPoints } from '@/lib/map-clustering'
import { normalizeCommutePoint, type CommutePoint } from '@/lib/commute'
import { formatPrice } from '@/lib/utils'
import type { Property } from '@/lib/types'

const BUCHAREST_CENTER: [number, number] = [44.4268, 26.1025]
const RADIUS_OPTIONS_KM = [1, 2, 3, 5]

interface PropertyMapViewProps {
  properties: Property[]
  highlightedId?: string | null
  onPinHover?: (id: string | null) => void
  onPinSelect?: (id: string) => void
  bounds?: MapBounds | null
  radius?: MapRadius | null
  onSearchVisibleArea?: (bounds: MapBounds) => void
  onRadiusChange?: (radius: MapRadius | null) => void
  polygon?: MapPolygon | null
  onPolygonChange?: (polygon: MapPolygon | null) => void
  commuteDestination?: CommutePoint | null
  onCommuteDestinationChange?: (d: CommutePoint | null) => void
  /** Tailwind height classes for the map frame. */
  className?: string
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function shortPrice(property: Property): string {
  if (property.currency === 'EUR' && property.price >= 10_000) {
    const thousands = Math.round(property.price / 1000)
    return `${thousands.toLocaleString('ro-RO')}k €`
  }
  return formatPrice(property.price, property.currency)
}

function pinHtml(property: Property, highlighted: boolean): string {
  const demoDot = property.isDemo
    ? '<span aria-hidden="true" style="display:inline-block;width:6px;height:6px;border-radius:9999px;background:#b45309;margin-right:4px;vertical-align:1px"></span>'
    : ''
  const styles = highlighted
    ? 'background:#1d1a15;color:#faf6ef;border-color:#1d1a15'
    : 'background:#fffdf8;color:#1d1a15;border-color:#cbbfa5'
  return `<span style="display:inline-flex;align-items:center;white-space:nowrap;padding:3px 8px;border:1px solid;border-radius:6px;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;box-shadow:0 1px 3px rgba(29,26,21,.25);${styles}">${demoDot}${escapeHtml(shortPrice(property))}</span>`
}

function clusterHtml(count: number): string {
  return `<span style="display:inline-flex;align-items:center;justify-content:center;min-width:34px;height:34px;padding:0 8px;border:1px solid #145c3f;border-radius:9999px;background:#145c3f;color:#faf6ef;font-size:13px;font-weight:700;font-variant-numeric:tabular-nums;box-shadow:0 1px 4px rgba(29,26,21,.35)">${count}</span>`
}

function popupHtml(property: Property): string {
  const demo = property.isDemo
    ? '<span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#b45309;color:#fff;font-size:10px;font-weight:700;margin-left:6px;vertical-align:1px">Demo</span>'
    : ''
  const meta = [property.zone, `${property.areaSqm} m²`, property.rooms > 0 ? `${property.rooms} cam.` : null]
    .filter(Boolean)
    .join(' · ')
  return `<div style="min-width:180px;font-family:inherit">
    <div style="font-weight:600;font-size:13px;line-height:1.35">${escapeHtml(property.title)}${demo}</div>
    <div style="color:#5f574b;font-size:12px;margin-top:2px">${escapeHtml(meta)}</div>
    <div style="font-weight:700;font-size:14px;margin-top:4px;font-variant-numeric:tabular-nums">${escapeHtml(formatPrice(property.price, property.currency))}</div>
    <a href="/proprietati/${encodeURIComponent(property.slug)}" style="display:inline-block;margin-top:6px;font-size:12px;font-weight:600;color:#145c3f">Vezi detaliile</a>
  </div>`
}

export function PropertyMapView({
  properties,
  highlightedId = null,
  onPinHover,
  onPinSelect,
  bounds = null,
  radius = null,
  onSearchVisibleArea,
  onRadiusChange,
  polygon = null,
  onPolygonChange,
  commuteDestination = null,
  onCommuteDestinationChange,
  className = 'h-[520px]',
}: PropertyMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<Leaflet.Map | null>(null)
  const leafletRef = useRef<typeof Leaflet | null>(null)
  const markersRef = useRef<Map<string, Leaflet.Marker>>(new Map())
  const clusterMarkersRef = useRef<Map<string, Leaflet.Marker>>(new Map())
  const [zoom, setZoom] = useState(12)
  const circleRef = useRef<Leaflet.Circle | null>(null)
  const polygonLayerRef = useRef<Leaflet.Polygon | null>(null)
  const draftLayerRef = useRef<Leaflet.LayerGroup | null>(null)
  const [drawMode, setDrawMode] = useState(false)
  const [draft, setDraft] = useState<MapPolygon>([])
  const [drawError, setDrawError] = useState('')
  const fittedRef = useRef(false)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState('')
  const [tileError, setTileError] = useState(false)
  const [pendingBounds, setPendingBounds] = useState<MapBounds | null>(null)
  const [radiusMode, setRadiusMode] = useState(false)
  const [destinationMode, setDestinationMode] = useState(false)
  const destinationMarkerRef = useRef<Leaflet.CircleMarker | null>(null)

  const located = useMemo(() => properties.filter(hasCoordinates), [properties])
  const withoutCoordinates = useMemo(() => countWithoutCoordinates(properties), [properties])

  const callbacksRef = useRef({ onPinHover, onPinSelect, onRadiusChange, onPolygonChange, onCommuteDestinationChange })
  useEffect(() => {
    callbacksRef.current = { onPinHover, onPinSelect, onRadiusChange, onPolygonChange, onCommuteDestinationChange }
  }, [onPinHover, onPinSelect, onRadiusChange, onPolygonChange, onCommuteDestinationChange])
  const radiusModeRef = useRef(radiusMode)
  useEffect(() => {
    radiusModeRef.current = radiusMode
  }, [radiusMode])
  const drawModeRef = useRef(drawMode)
  useEffect(() => {
    drawModeRef.current = drawMode
  }, [drawMode])
  const destinationModeRef = useRef(destinationMode)
  useEffect(() => {
    destinationModeRef.current = destinationMode
  }, [destinationMode])
  const radiusRef = useRef(radius)
  useEffect(() => {
    radiusRef.current = radius
  }, [radius])
  const appliedBoundsRef = useRef(bounds)
  useEffect(() => {
    appliedBoundsRef.current = bounds
  }, [bounds])

  // ── Map init (Leaflet lazy-loaded; list-only view never downloads it) ──
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    let cancelled = false
    const container = containerRef.current

    void import('leaflet')
      .then((L) => {
        if (cancelled || mapRef.current) return
        leafletRef.current = L
        const map = L.map(container, {
          center: BUCHAREST_CENTER,
          zoom: 12,
          zoomControl: false,
          scrollWheelZoom: true,
        })
        mapRef.current = map
        L.control.zoom({ position: 'topright' }).addTo(map)
        const tiles = L.tileLayer(
          process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
          {
            maxZoom: 19,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
          },
        )
        tiles.on('tileerror', () => setTileError(true))
        tiles.on('load', () => setTileError(false))
        tiles.addTo(map)

        map.on('zoomend', () => setZoom(map.getZoom()))
        map.on('moveend', () => {
          const visible = map.getBounds()
          const next = normalizeBounds({
            south: visible.getSouth(),
            west: visible.getWest(),
            north: visible.getNorth(),
            east: visible.getEast(),
          })
          setPendingBounds(boundsEqual(next, appliedBoundsRef.current) ? null : next)
        })

        map.on('click', (event: Leaflet.LeafletMouseEvent) => {
          if (drawModeRef.current) {
            setDrawError('')
            setDraft((current) => {
              if (current.length >= MAX_POLYGON_VERTICES) {
                setDrawError(`Maximum ${MAX_POLYGON_VERTICES} de puncte. Închide forma sau șterge un punct.`)
                return current
              }
              return [...current, { lat: event.latlng.lat, lng: event.latlng.lng }]
            })
            return
          }
          if (destinationModeRef.current) {
            callbacksRef.current.onCommuteDestinationChange?.(
              normalizeCommutePoint({ lat: event.latlng.lat, lng: event.latlng.lng }),
            )
            setDestinationMode(false)
            return
          }
          if (!radiusModeRef.current) return
          const current = radiusRef.current
          callbacksRef.current.onRadiusChange?.(
            normalizeRadius({
              lat: event.latlng.lat,
              lng: event.latlng.lng,
              km: current?.km ?? 2,
            }),
          )
        })

        setMapReady(true)
        window.setTimeout(() => map.invalidateSize(), 50)
      })
      .catch((error) => {
        if (cancelled) return
        console.error('Map initialization failed:', error)
        setMapError('Harta nu a putut fi încărcată. Lista de proprietăți rămâne disponibilă.')
      })

    const markers = markersRef.current
    const clusterMarkers = clusterMarkersRef.current
    return () => {
      cancelled = true
      markers.clear()
      clusterMarkers.clear()
      circleRef.current = null
      polygonLayerRef.current = null
      draftLayerRef.current = null
      mapRef.current?.remove()
      mapRef.current = null
      leafletRef.current = null
      fittedRef.current = false
    }
  }, [])

  // ── Markers (clustered below zoom 15; highlighted pin never clusters) ──
  useEffect(() => {
    const L = leafletRef.current
    const map = mapRef.current
    if (!mapReady || !L || !map) return

    const { clusters, singles } = clusterPoints(located, zoom, {
      highlightedId,
    })

    const seenClusters = new Set<string>()
    for (const cluster of clusters) {
      seenClusters.add(cluster.id)
      const existing = clusterMarkersRef.current.get(cluster.id)
      if (existing) {
        existing.setLatLng([cluster.lat, cluster.lng])
        continue
      }
      const marker = L.marker([cluster.lat, cluster.lng], {
        icon: L.divIcon({
          html: clusterHtml(cluster.members.length),
          className: 'hqs-property-map-cluster',
          iconSize: undefined,
          iconAnchor: [17, 17],
        }),
        keyboard: true,
        title: `${cluster.members.length} proprietăți grupate — apasă pentru apropiere`,
      })
      marker.on('click', () => {
        map.fitBounds(
          L.latLngBounds(
            cluster.members.map((m) => [m.lat, m.lng] as [number, number]),
          ),
          { padding: [48, 48], maxZoom: 16 },
        )
      })
      marker.addTo(map)
      clusterMarkersRef.current.set(cluster.id, marker)
    }
    for (const [id, marker] of clusterMarkersRef.current) {
      if (!seenClusters.has(id)) {
        marker.remove()
        clusterMarkersRef.current.delete(id)
      }
    }

    const seen = new Set<string>()
    for (const property of singles) {
      seen.add(property.id)
      const highlighted = highlightedId === property.id
      const icon = L.divIcon({
        html: pinHtml(property, highlighted),
        className: 'hqs-property-map-pin',
        iconSize: undefined,
        iconAnchor: [24, 14],
      })
      const existing = markersRef.current.get(property.id)
      if (existing) {
        existing.setLatLng([property.lat, property.lng])
        existing.setIcon(icon)
        existing.setZIndexOffset(highlighted ? 1000 : 0)
        continue
      }
      const marker = L.marker([property.lat, property.lng], {
        icon,
        keyboard: true,
        title: `${property.title} — ${formatPrice(property.price, property.currency)}${property.isDemo ? ' (Demo)' : ''}`,
      })
      marker.bindPopup(popupHtml(property), { closeButton: true })
      marker.on('mouseover', () => callbacksRef.current.onPinHover?.(property.id))
      marker.on('mouseout', () => callbacksRef.current.onPinHover?.(null))
      marker.on('focus', () => callbacksRef.current.onPinHover?.(property.id))
      marker.on('blur', () => callbacksRef.current.onPinHover?.(null))
      marker.on('click', () => callbacksRef.current.onPinSelect?.(property.id))
      marker.addTo(map)
      markersRef.current.set(property.id, marker)
    }
    for (const [id, marker] of markersRef.current) {
      if (!seen.has(id)) {
        marker.remove()
        markersRef.current.delete(id)
      }
    }

    if (!fittedRef.current && located.length > 0) {
      fittedRef.current = true
      if (bounds) {
        map.fitBounds(
          [
            [bounds.south, bounds.west],
            [bounds.north, bounds.east],
          ],
          { padding: [24, 24] },
        )
      } else if (!radius) {
        map.fitBounds(
          L.latLngBounds(located.map((p) => [p.lat, p.lng] as [number, number])),
          { padding: [32, 32], maxZoom: 14 },
        )
      }
    }
    // bounds/radius only steer the first fit; later changes are user-driven.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, located, highlightedId, zoom])

  // ── Radius circle ──
  useEffect(() => {
    const L = leafletRef.current
    const map = mapRef.current
    if (!mapReady || !L || !map) return
    if (!radius) {
      circleRef.current?.remove()
      circleRef.current = null
      return
    }
    if (circleRef.current) {
      circleRef.current.setLatLng([radius.lat, radius.lng])
      circleRef.current.setRadius(radius.km * 1000)
    } else {
      circleRef.current = L.circle([radius.lat, radius.lng], {
        radius: radius.km * 1000,
        color: '#145c3f',
        weight: 1.5,
        fillColor: '#145c3f',
        fillOpacity: 0.08,
      }).addTo(map)
      map.fitBounds(circleRef.current.getBounds(), { padding: [24, 24] })
    }
  }, [mapReady, radius])

  // ── Applied polygon + draft shape ──
  useEffect(() => {
    const L = leafletRef.current
    const map = mapRef.current
    if (!mapReady || !L || !map) return
    polygonLayerRef.current?.remove()
    polygonLayerRef.current = null
    if (isValidPolygon(polygon)) {
      polygonLayerRef.current = L.polygon(
        polygon.map((point) => [point.lat, point.lng] as [number, number]),
        { color: '#145c3f', weight: 2, fillColor: '#145c3f', fillOpacity: 0.08 },
      ).addTo(map)
    }
  }, [mapReady, polygon])

  useEffect(() => {
    const L = leafletRef.current
    const map = mapRef.current
    if (!mapReady || !L || !map) return
    draftLayerRef.current?.remove()
    draftLayerRef.current = null
    if (!drawMode || draft.length === 0) return
    const group = L.layerGroup()
    if (draft.length >= 2) {
      L.polyline(
        draft.map((point) => [point.lat, point.lng] as [number, number]),
        { color: '#b45309', weight: 2, dashArray: '6 4' },
      ).addTo(group)
    }
    draft.forEach((point, index) => {
      L.circleMarker([point.lat, point.lng], {
        radius: index === 0 ? 7 : 5,
        color: '#b45309',
        weight: 2,
        fillColor: '#fffdf8',
        fillOpacity: 1,
      })
        .bindTooltip(index === 0 ? 'Primul punct' : `Punctul ${index + 1}`, { direction: 'top' })
        .addTo(group)
    })
    group.addTo(map)
    draftLayerRef.current = group
  }, [mapReady, drawMode, draft])

  // ── Commute destination marker ──
  useEffect(() => {
    const L = leafletRef.current
    const map = mapRef.current
    if (!mapReady || !L || !map) return
    destinationMarkerRef.current?.remove()
    destinationMarkerRef.current = null
    if (!commuteDestination) return
    destinationMarkerRef.current = L.circleMarker(
      [commuteDestination.lat, commuteDestination.lng],
      { radius: 9, color: '#7c2d12', weight: 3, fillColor: '#f59e0b', fillOpacity: 1 },
    ).bindTooltip('Destinație (timp de drum cu mașina)', { direction: 'top' }).addTo(map)
  }, [mapReady, commuteDestination])

  const closeShape = () => {
    const candidate = normalizePolygon(draft)
    if (candidate.length < 3) {
      setDrawError('Adaugă cel puțin 3 puncte pe hartă, apoi închide forma.')
      return
    }
    if (!isSimplePolygon(candidate) || !isValidPolygon(candidate)) {
      setDrawError('Forma se intersectează singură sau e degenerată. Șterge puncte și redesenează fără linii încrucișate.')
      return
    }
    onPolygonChange?.(candidate)
    setDraft([])
    setDrawMode(false)
    setDrawError('')
  }

  const cancelDraw = () => {
    setDraft([])
    setDrawMode(false)
    setDrawError('')
  }

  const applyVisibleArea = () => {
    if (!pendingBounds) return
    onSearchVisibleArea?.(pendingBounds)
    setPendingBounds(null)
  }

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="relative">
        <div
          ref={containerRef}
          role="application"
          aria-label="Hartă cu proprietățile din catalog. Desenarea unei zone se face cu mouse-ul sau atingerea; de la tastatură folosește căutarea în zona vizibilă sau raza, iar lista rămâne navigabilă complet."
          className={`w-full ${className}`}
        />

        {!mapReady && !mapError && (
          <div className="absolute inset-0 z-[500] flex items-center justify-center bg-card" role="status">
            <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Încărcăm harta…
            </span>
          </div>
        )}

        {mapError && (
          <div className="absolute inset-0 z-[500] flex flex-col items-center justify-center gap-2 bg-card px-6 text-center" role="alert">
            <MapPinOff className="h-8 w-8 text-muted-foreground/50" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">{mapError}</p>
          </div>
        )}

        {mapReady && !mapError && (
          <>
            <div className="absolute left-3 top-3 z-[500] flex flex-col items-start gap-2">
              <span className="rounded-md border bg-card px-2.5 py-1 text-sm shadow-sm">
                <span className="font-medium tabular-nums">{located.length}</span>{' '}
                <span className="text-muted-foreground">
                  {located.length === 1 ? 'proprietate pe hartă' : 'proprietăți pe hartă'}
                </span>
              </span>
              {pendingBounds && onSearchVisibleArea && (
                <Button size="sm" className="shadow-sm" onClick={applyVisibleArea}>
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  Caută în zona vizibilă
                </Button>
              )}
            </div>

            <div className="absolute bottom-3 left-3 z-[500] flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant={radiusMode ? 'default' : 'outline'}
                className="bg-card shadow-sm"
                aria-pressed={radiusMode}
                onClick={() => { cancelDraw(); setDestinationMode(false); setRadiusMode((value) => !value) }}
              >
                <CircleDashed className="h-3.5 w-3.5" aria-hidden="true" />
                Rază
              </Button>

              <Button
                size="sm"
                variant={drawMode ? 'default' : 'outline'}
                className="bg-card shadow-sm"
                aria-pressed={drawMode}
                onClick={() => {
                  if (drawMode) cancelDraw()
                  else {
                    setRadiusMode(false)
                    setDrawMode(true)
                    setDraft([])
                    setDrawError('')
                  }
                }}
              >
                <Pentagon className="h-3.5 w-3.5" aria-hidden="true" />
                Desenează zonă
              </Button>
              {onCommuteDestinationChange && (
                <Button
                  size="sm"
                  variant={destinationMode ? 'default' : 'outline'}
                  className="bg-card shadow-sm"
                  aria-pressed={destinationMode}
                  aria-label="Alege destinația pentru timpul de drum cu mașina. Alternativ, introdu coordonatele în panoul de sub filtre."
                  onClick={() => { cancelDraw(); setRadiusMode(false); setDestinationMode((v) => !v) }}
                >
                  <Car className="h-3.5 w-3.5" aria-hidden="true" />
                  Destinație
                </Button>
              )}
              {destinationMode && (
                <span className="rounded-md border bg-card px-2.5 py-1.5 text-xs text-muted-foreground shadow-sm" role="status">
                  Apasă pe hartă pentru a alege destinația.
                </span>
              )}
              {drawMode && (
                <>
                  <span className="rounded-md border bg-card px-2.5 py-1.5 text-xs text-muted-foreground shadow-sm" role="status">
                    {draft.length === 0
                      ? 'Apasă pe hartă pentru primul punct al zonei.'
                      : `${draft.length} ${draft.length === 1 ? 'punct' : 'puncte'} — apasă pentru a adăuga, apoi închide forma.`}
                  </span>
                  <Button size="sm" className="shadow-sm" disabled={draft.length < 3} onClick={closeShape}>
                    Închide forma
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="bg-card shadow-sm"
                    disabled={draft.length === 0}
                    aria-label="Șterge ultimul punct"
                    onClick={() => setDraft((current) => current.slice(0, -1))}
                  >
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Înapoi
                  </Button>
                  <Button size="sm" variant="outline" className="bg-card shadow-sm" onClick={cancelDraw}>
                    Anulează
                  </Button>
                </>
              )}
              {drawError && (
                <span className="rounded-md border bg-card px-2.5 py-1.5 text-xs text-destructive shadow-sm" role="alert">
                  {drawError}
                </span>
              )}
              {polygon && !drawMode && (
                <Button
                  size="sm"
                  variant="outline"
                  className="bg-card shadow-sm"
                  aria-label="Șterge zona desenată"
                  onClick={() => onPolygonChange?.(null)}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Șterge zona desenată
                </Button>
              )}
              {radiusMode && !radius && (
                <span className="rounded-md border bg-card px-2.5 py-1.5 text-xs text-muted-foreground shadow-sm">
                  Apasă pe hartă pentru a alege centrul razei.
                </span>
              )}
              {radius && (
                <>
                  {RADIUS_OPTIONS_KM.map((km) => (
                    <Button
                      key={km}
                      size="sm"
                      variant={radius.km === km ? 'default' : 'outline'}
                      className="bg-card tabular-nums shadow-sm"
                      aria-pressed={radius.km === km}
                      aria-label={`Rază de ${km} kilometri`}
                      onClick={() => onRadiusChange?.(normalizeRadius({ ...radius, km }))}
                    >
                      {km} km
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    variant="outline"
                    className="bg-card shadow-sm"
                    aria-label="Șterge filtrul de rază"
                    onClick={() => {
                      onRadiusChange?.(null)
                      setRadiusMode(false)
                    }}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Șterge raza
                  </Button>
                </>
              )}
            </div>

            {located.length === 0 && (
              <div className="pointer-events-none absolute inset-x-0 top-16 z-[500] flex justify-center px-4">
                <p className="rounded-md border bg-card px-3 py-2 text-center text-sm text-muted-foreground shadow-sm" role="status">
                  {properties.length === 0
                    ? 'Nicio proprietate în zona selectată. Mărește zona sau șterge filtrele.'
                    : 'Proprietățile din listă nu au coordonate, deci nu pot fi arătate pe hartă.'}
                </p>
              </div>
            )}

            {tileError && (
              <div className="absolute right-3 top-14 z-[500] max-w-56 rounded-md border bg-card px-2.5 py-1.5 text-xs text-muted-foreground shadow-sm" role="status">
                Fundalul hărții nu s-a încărcat complet. Pinii și lista rămân funcționale.
              </div>
            )}
          </>
        )}
      </div>

      {withoutCoordinates > 0 && (
        <p className="border-t px-3 py-2 text-xs text-muted-foreground">
          {withoutCoordinates === 1
            ? 'O proprietate fără coordonate nu apare pe hartă, dar rămâne în listă.'
            : `${withoutCoordinates} proprietăți fără coordonate nu apar pe hartă, dar rămân în listă.`}
          {(bounds || radius || polygon) && ' Cu filtrul de zonă activ, proprietățile fără coordonate sunt excluse din rezultate.'}
        </p>
      )}
    </div>
  )
}
