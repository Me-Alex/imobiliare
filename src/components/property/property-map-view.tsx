'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import type * as Leaflet from 'leaflet'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowRight,
  BedDouble,
  Building2,
  Home,
  Loader2,
  LocateFixed,
  MapPin,
  MapPinOff,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Search,
  Star,
  Store,
  TreePine,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  BUCHAREST_CENTER,
  clusterPoints,
  isPointInBounds,
  resolvePropertyCoordinates,
  type LocatedProperty,
  type MapBoundsBox,
} from '@/lib/map-clustering'
import { getPropertyImages } from '@/lib/property-details'
import { formatBucharestLocation, formatPrice } from '@/lib/utils'
import type { Property } from '@/lib/types'

const TYPE_META: Record<
  string,
  { color: string; label: string; icon: typeof Home }
> = {
  APARTMENT: { color: '#10b981', label: 'Apartament', icon: Building2 },
  HOUSE: { color: '#f59e0b', label: 'Casă', icon: Home },
  VILLA: { color: '#f43f5e', label: 'Vilă', icon: Star },
  LAND: { color: '#14b8a6', label: 'Teren', icon: TreePine },
  COMMERCIAL: { color: '#64748b', label: 'Comercial', icon: Store },
}

const TRANSACTION_LABELS: Record<string, string> = {
  SALE: 'Vânzare',
  RENT: 'Închiriere',
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function formatCompactPinPrice(property: Property): string {
  if (property.currency === 'EUR') {
    if (property.price >= 1_000_000) {
      return `${(property.price / 1_000_000).toLocaleString('ro-RO', { maximumFractionDigits: 2 })}M €`
    }
    if (property.price >= 10_000) {
      return `${Math.round(property.price / 1000).toLocaleString('ro-RO')}k €`
    }
    return `${property.price.toLocaleString('ro-RO')} €`
  }
  return formatPrice(property.price, property.currency)
}

function buildPinHtml(property: LocatedProperty, active: boolean): string {
  const typeColor = TYPE_META[property.type]?.color ?? '#10b981'
  const pillStyle = active
    ? 'background:#047857;color:#ffffff;border-color:#065f46;transform:scale(1.08);box-shadow:0 8px 20px rgba(4,120,87,.38)'
    : 'background:#ffffff;color:#0f172a;border-color:#cbd5e1;box-shadow:0 4px 12px rgba(15,23,42,.18)'
  const dotColor = active ? '#a7f3d0' : typeColor
  const pointerColor = active ? '#047857' : '#ffffff'

  return `
    <div style="display:inline-flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);cursor:pointer">
      <span style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap;padding:4px 9px;border:1.5px solid;border-radius:9999px;font-size:12px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums;transition:transform .15s ease,background-color .15s ease;${pillStyle}">
        <span style="width:7px;height:7px;border-radius:9999px;background:${dotColor};flex-shrink:0"></span>
        <span>${escapeHtml(formatCompactPinPrice(property))}</span>
      </span>
      <span style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${pointerColor};margin-top:-1px;filter:drop-shadow(0 1px 1px rgba(15,23,42,.14))"></span>
    </div>
  `
}

function buildClusterHtml(count: number): string {
  return `
    <div style="transform:translate(-50%,-50%);cursor:pointer">
      <span style="display:inline-flex;align-items:center;justify-content:center;min-width:38px;height:38px;padding:0 10px;border:2.5px solid #ffffff;border-radius:9999px;background:linear-gradient(135deg,#059669,#047857);color:#ffffff;font-size:13px;font-weight:800;font-variant-numeric:tabular-nums;box-shadow:0 6px 16px rgba(4,120,87,.36)">
        ${count}
      </span>
    </div>
  `
}

function boundsChangedSignificantly(a: MapBoundsBox | null, b: MapBoundsBox | null): boolean {
  if (!a || !b) return a !== b
  const eps = 0.0012
  return (
    Math.abs(a.south - b.south) > eps ||
    Math.abs(a.west - b.west) > eps ||
    Math.abs(a.north - b.north) > eps ||
    Math.abs(a.east - b.east) > eps
  )
}

interface PropertyMapViewProps {
  properties: Property[]
}

export function PropertyMapView({ properties }: PropertyMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<Leaflet.Map | null>(null)
  const leafletRef = useRef<typeof Leaflet | null>(null)
  const markersRef = useRef<Map<string, Leaflet.Marker>>(new Map())
  const clusterMarkersRef = useRef<Map<string, Leaflet.Marker>>(new Map())
  const fittedKeyRef = useRef<string>('')
  const suppressMoveRef = useRef(false)

  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState('')
  const [tileWarning, setTileWarning] = useState(false)
  const [retrySeed, setRetrySeed] = useState(0)
  const [zoom, setZoom] = useState(12)

  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)

  const [appliedBounds, setAppliedBounds] = useState<MapBoundsBox | null>(null)
  const [pendingBounds, setPendingBounds] = useState<MapBoundsBox | null>(null)
  const appliedBoundsRef = useRef<MapBoundsBox | null>(null)

  useEffect(() => {
    appliedBoundsRef.current = appliedBounds
  }, [appliedBounds])

  const allLocated = useMemo<LocatedProperty[]>(
    () => properties.map(resolvePropertyCoordinates),
    [properties],
  )

  const visibleProperties = useMemo<LocatedProperty[]>(() => {
    if (!appliedBounds) return allLocated
    return allLocated.filter((item) =>
      isPointInBounds(item.resolvedLat, item.resolvedLng, appliedBounds),
    )
  }, [allLocated, appliedBounds])

  const pendingMatchCount = useMemo(() => {
    if (!pendingBounds) return visibleProperties.length
    return allLocated.filter((item) =>
      isPointInBounds(item.resolvedLat, item.resolvedLng, pendingBounds),
    ).length
  }, [allLocated, pendingBounds, visibleProperties.length])

  const selectedProperty = useMemo(
    () => visibleProperties.find((p) => p.id === selectedId) ?? null,
    [selectedId, visibleProperties],
  )

  const activePinId = selectedId ?? hoveredId

  const fitAllProperties = useCallback((targetList: LocatedProperty[]) => {
    const L = leafletRef.current
    const map = mapRef.current
    if (!L || !map) return

    suppressMoveRef.current = true
    if (targetList.length === 0) {
      map.setView(BUCHAREST_CENTER, 12)
    } else if (targetList.length === 1) {
      const only = targetList[0]!
      map.setView([only.resolvedLat, only.resolvedLng], 15)
    } else {
      const bounds = L.latLngBounds(
        targetList.map((p) => [p.resolvedLat, p.resolvedLng] as [number, number]),
      )
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 })
    }
    setPendingBounds(null)
    window.setTimeout(() => {
      suppressMoveRef.current = false
    }, 250)
  }, [])

  // Initialize Leaflet map
  useEffect(() => {
    if (!containerRef.current) return
    let cancelled = false
    const container = containerRef.current

    void import('leaflet')
      .then((L) => {
        if (cancelled) return
        if (mapRef.current) {
          mapRef.current.remove()
          mapRef.current = null
        }

        leafletRef.current = L
        const map = L.map(container, {
          center: BUCHAREST_CENTER,
          zoom: 12,
          zoomControl: false,
          scrollWheelZoom: true,
        })
        mapRef.current = map

        L.control.zoom({ position: 'bottomright' }).addTo(map)

        const tiles = L.tileLayer(
          process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
          {
            maxZoom: 19,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
          },
        )
        tiles.on('tileerror', () => setTileWarning(true))
        tiles.on('load', () => setTileWarning(false))
        tiles.addTo(map)

        map.on('zoomend', () => {
          setZoom(map.getZoom())
        })

        map.on('moveend', () => {
          if (suppressMoveRef.current) return
          const b = map.getBounds()
          const next: MapBoundsBox = {
            south: Number(b.getSouth().toFixed(5)),
            west: Number(b.getWest().toFixed(5)),
            north: Number(b.getNorth().toFixed(5)),
            east: Number(b.getEast().toFixed(5)),
          }
          if (boundsChangedSignificantly(next, appliedBoundsRef.current)) {
            setPendingBounds(next)
          } else {
            setPendingBounds(null)
          }
        })

        map.on('click', () => {
          setSelectedId(null)
        })

        setMapError('')
        setMapReady(true)

        // Ensure accurate dimensions during and after framer-motion entrance
        window.setTimeout(() => map.invalidateSize(), 60)
        window.setTimeout(() => map.invalidateSize(), 320)
      })
      .catch((error) => {
        if (cancelled) return
        console.error('Catalog map initialization failed:', error)
        setMapReady(false)
        setMapError('Harta interactivă nu a putut fi încărcată momentan.')
      })

    const markers = markersRef.current
    const clusters = clusterMarkersRef.current
    return () => {
      cancelled = true
      markers.clear()
      clusters.clear()
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
      }
      leafletRef.current = null
      fittedKeyRef.current = ''
    }
  }, [retrySeed])

  // Keep map dimensions synced when sidebar toggles or viewport resizes
  useEffect(() => {
    const container = containerRef.current
    const map = mapRef.current
    if (!container || !map || !mapReady) return

    const timer = window.setTimeout(() => map.invalidateSize(), 220)
    if (typeof ResizeObserver === 'undefined') {
      return () => window.clearTimeout(timer)
    }
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false })
    })
    observer.observe(container)
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
    }
  }, [mapReady, sidebarOpen])

  // Reset viewport bounds filter when external catalog filters change
  const propertiesSignature = useMemo(
    () => allLocated.map((p) => p.id).join('|'),
    [allLocated],
  )

  useEffect(() => {
    setAppliedBounds(null)
    setPendingBounds(null)
    if (selectedId && !allLocated.some((p) => p.id === selectedId)) {
      setSelectedId(null)
    }
  }, [propertiesSignature, allLocated, selectedId])

  // Fit bounds when the set of catalog properties changes
  useEffect(() => {
    if (!mapReady || !mapRef.current || !leafletRef.current) return
    if (fittedKeyRef.current === propertiesSignature) return
    fittedKeyRef.current = propertiesSignature
    fitAllProperties(allLocated)
  }, [allLocated, fitAllProperties, mapReady, propertiesSignature])

  // Render clustered & individual markers
  useEffect(() => {
    const L = leafletRef.current
    const map = mapRef.current
    if (!mapReady || !L || !map) return

    const { clusters, singles } = clusterPoints(visibleProperties, zoom, {
      highlightedId: activePinId,
    })

    const seenClusters = new Set<string>()
    for (const cluster of clusters) {
      seenClusters.add(cluster.id)
      const icon = L.divIcon({
        html: buildClusterHtml(cluster.members.length),
        className: 'hqs-property-map-cluster',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      })
      const existing = clusterMarkersRef.current.get(cluster.id)
      if (existing) {
        existing.setLatLng([cluster.lat, cluster.lng])
        existing.setIcon(icon)
        continue
      }
      const marker = L.marker([cluster.lat, cluster.lng], {
        icon,
        keyboard: true,
        title: `${cluster.members.length} proprietăți în această zonă — click pentru apropiere`,
      })
      marker.on('click', (event: Leaflet.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(event)
        const bounds = L.latLngBounds(
          cluster.members.map((m) => [m.resolvedLat, m.resolvedLng] as [number, number]),
        )
        map.fitBounds(bounds, { padding: [52, 52], maxZoom: 16 })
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

    const seenSingles = new Set<string>()
    for (const property of singles) {
      seenSingles.add(property.id)
      const isActive = activePinId === property.id
      const icon = L.divIcon({
        html: buildPinHtml(property, isActive),
        className: 'hqs-property-map-pin',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      })

      const existing = markersRef.current.get(property.id)
      if (existing) {
        existing.setLatLng([property.resolvedLat, property.resolvedLng])
        existing.setIcon(icon)
        existing.setZIndexOffset(isActive ? 1000 : 0)
        continue
      }

      const marker = L.marker([property.resolvedLat, property.resolvedLng], {
        icon,
        keyboard: true,
        zIndexOffset: isActive ? 1000 : 0,
        title: `${property.title} — ${formatPrice(property.price, property.currency)}`,
      })

      marker.on('mouseover', () => setHoveredId(property.id))
      marker.on('mouseout', () => setHoveredId((curr) => (curr === property.id ? null : curr)))
      marker.on('focus', () => setHoveredId(property.id))
      marker.on('blur', () => setHoveredId((curr) => (curr === property.id ? null : curr)))
      marker.on('click', (event: Leaflet.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(event)
        setSelectedId(property.id)
        const cardEl = document.getElementById(`map-sidebar-card-${property.id}`)
        cardEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      })

      marker.addTo(map)
      markersRef.current.set(property.id, marker)
    }

    for (const [id, marker] of markersRef.current) {
      if (!seenSingles.has(id)) {
        marker.remove()
        markersRef.current.delete(id)
      }
    }
  }, [activePinId, mapReady, visibleProperties, zoom])

  const handleFocusPropertyFromList = useCallback((property: LocatedProperty) => {
    setSelectedId(property.id)
    const map = mapRef.current
    if (!map) return
    suppressMoveRef.current = true
    map.flyTo([property.resolvedLat, property.resolvedLng], Math.max(map.getZoom(), 15), {
      duration: 0.45,
    })
    window.setTimeout(() => {
      suppressMoveRef.current = false
    }, 520)
  }, [])

  const handleApplyViewportFilter = useCallback(() => {
    if (!pendingBounds) return
    setAppliedBounds(pendingBounds)
    setPendingBounds(null)
  }, [pendingBounds])

  const handleResetViewportFilter = useCallback(() => {
    setAppliedBounds(null)
    setPendingBounds(null)
    fitAllProperties(allLocated)
  }, [allLocated, fitAllProperties])

  return (
    <div
      data-testid="properties-interactive-map"
      className="overflow-hidden rounded-2xl border bg-card shadow-sm"
    >
      <div
        className={`grid grid-cols-1 ${
          sidebarOpen ? 'lg:grid-cols-[minmax(0,1fr)_350px]' : 'lg:grid-cols-1'
        }`}
      >
        {/* Interactive Map Column */}
        <div className="relative h-[500px] sm:h-[580px] lg:h-[620px] w-full bg-muted/40">
          <div
            ref={containerRef}
            role="application"
            aria-label="Hartă interactivă cu proprietățile disponibile în București"
            className="h-full w-full"
          />

          {/* Top-left Status & Viewport Filter */}
          {mapReady && !mapError && (
            <div className="pointer-events-none absolute left-3.5 top-3.5 z-[500] flex flex-wrap items-center gap-2 pr-14">
              <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-card/95 px-3 py-1.5 text-xs sm:text-sm shadow-md backdrop-blur-md">
                <MapPin className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                <span className="font-semibold tabular-nums text-foreground">
                  {visibleProperties.length}
                </span>
                <span className="text-muted-foreground">
                  {visibleProperties.length === 1 ? 'proprietate pe hartă' : 'proprietăți pe hartă'}
                </span>
              </div>

              {pendingBounds && (
                <Button
                  type="button"
                  size="sm"
                  onClick={handleApplyViewportFilter}
                  className="pointer-events-auto h-8 gap-1.5 rounded-xl px-3 text-xs shadow-md"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  Filtrează zona vizibilă ({pendingMatchCount})
                </Button>
              )}

              {appliedBounds && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleResetViewportFilter}
                  className="pointer-events-auto h-8 gap-1.5 rounded-xl border border-border/70 bg-card/95 px-3 text-xs shadow-md backdrop-blur-md hover:bg-accent"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Toată harta ({allLocated.length})
                </Button>
              )}
            </div>
          )}

          {/* Top-right Map Utility Buttons */}
          {mapReady && !mapError && (
            <div className="absolute right-3.5 top-3.5 z-[500] flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fitAllProperties(visibleProperties.length > 0 ? visibleProperties : allLocated)}
                className="h-9 gap-1.5 rounded-xl border-border/70 bg-card/95 px-2.5 text-xs shadow-md backdrop-blur-md hover:bg-accent"
                aria-label="Cuprinde toate proprietățile pe hartă"
              >
                <LocateFixed className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span className="hidden sm:inline">Cuprinde ofertele</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSidebarOpen((open) => !open)}
                className="h-9 gap-1.5 rounded-xl border-border/70 bg-card/95 px-2.5 text-xs shadow-md backdrop-blur-md hover:bg-accent"
                aria-expanded={sidebarOpen}
                aria-label={sidebarOpen ? 'Ascunde lista laterală' : 'Arată lista laterală'}
              >
                {sidebarOpen ? (
                  <>
                    <PanelRightClose className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span className="hidden sm:inline">Extinde harta</span>
                  </>
                ) : (
                  <>
                    <PanelRightOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>Listă ({visibleProperties.length})</span>
                  </>
                )}
              </Button>
            </div>
          )}

          {/* Bottom-left Compact Property Type Legend */}
          {mapReady && !mapError && !selectedProperty && (
            <div className="pointer-events-none absolute bottom-3.5 left-3.5 z-[500] hidden sm:block">
              <div className="rounded-xl border border-border/70 bg-card/95 px-3 py-2 shadow-md backdrop-blur-md">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {Object.entries(TYPE_META).map(([key, meta]) => (
                    <span key={key} className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span>{meta.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Selected Property Floating Preview Card */}
          <AnimatePresence>
            {selectedProperty && (
              <motion.div
                key={selectedProperty.id}
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.98 }}
                transition={{ duration: 0.2 }}
                className="absolute bottom-3.5 left-3.5 right-14 sm:right-auto sm:w-[360px] z-[550] overflow-hidden rounded-2xl border border-border/80 bg-card/98 shadow-xl backdrop-blur-md"
              >
                <div className="flex gap-3 p-3">
                  <a
                    href={`/proprietati/${encodeURIComponent(selectedProperty.slug)}`}
                    className="relative h-24 w-28 shrink-0 overflow-hidden rounded-xl bg-muted"
                  >
                    <Image
                      src={getPropertyImages(selectedProperty)[0]}
                      alt={selectedProperty.title}
                      fill
                      sizes="112px"
                      className="object-cover"
                    />
                    <Badge className="absolute left-1.5 top-1.5 border-0 bg-background/90 px-1.5 py-0 text-[10px] font-semibold text-foreground shadow-xs">
                      {TRANSACTION_LABELS[selectedProperty.transaction] || selectedProperty.transaction}
                    </Badge>
                  </a>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <a
                        href={`/proprietati/${encodeURIComponent(selectedProperty.slug)}`}
                        className="line-clamp-1 text-sm font-semibold text-foreground hover:text-primary transition-colors"
                      >
                        {selectedProperty.title}
                      </a>
                      <button
                        type="button"
                        onClick={() => setSelectedId(null)}
                        aria-label="Închide previzualizarea proprietății"
                        className="rounded-md p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {formatBucharestLocation(selectedProperty.zone, selectedProperty.sector)}
                    </p>

                    <div className="mt-1.5 flex items-center gap-2.5 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Maximize2 className="h-3 w-3" aria-hidden="true" />
                        {selectedProperty.areaSqm} m²
                      </span>
                      {selectedProperty.rooms > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <BedDouble className="h-3 w-3" aria-hidden="true" />
                          {selectedProperty.rooms} cam.
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-bold tabular-nums text-primary">
                        {formatPrice(selectedProperty.price, selectedProperty.currency)}
                      </span>
                      <a
                        href={`/proprietati/${encodeURIComponent(selectedProperty.slug)}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        Detalii
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Empty state overlay when active viewport has 0 properties */}
          {mapReady && !mapError && visibleProperties.length === 0 && (
            <div className="pointer-events-none absolute inset-x-0 top-16 z-[500] flex justify-center px-4">
              <div
                role="status"
                className="pointer-events-auto flex flex-col items-center gap-2 rounded-2xl border bg-card/95 px-4 py-3 text-center shadow-lg backdrop-blur-md"
              >
                <p className="text-xs sm:text-sm text-muted-foreground">
                  {allLocated.length === 0
                    ? 'Nicio proprietate nu corespunde filtrelor curente.'
                    : 'Nicio proprietate în perimetrul selectat pe hartă.'}
                </p>
                {appliedBounds && allLocated.length > 0 && (
                  <Button size="sm" variant="outline" onClick={handleResetViewportFilter} className="h-8 text-xs">
                    Arată toate cele {allLocated.length} proprietăți
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Subtle tile warning */}
          {mapReady && !mapError && tileWarning && (
            <div
              role="status"
              className="absolute right-3.5 top-16 z-[500] max-w-56 rounded-xl border bg-card/95 px-3 py-1.5 text-[11px] text-muted-foreground shadow-sm backdrop-blur-md"
            >
              Unele dale OpenStreetMap se încarcă mai greu; pinii rămân interactivi.
            </div>
          )}

          {/* Loading state */}
          {!mapReady && !mapError && (
            <div
              role="status"
              className="absolute inset-0 z-[500] flex flex-col items-center justify-center gap-2.5 bg-card/90 backdrop-blur-xs"
            >
              <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
              <span className="text-sm text-muted-foreground">Încărcăm harta interactivă a Bucureștiului…</span>
            </div>
          )}

          {/* Error state */}
          {mapError && (
            <div
              role="alert"
              className="absolute inset-0 z-[500] flex flex-col items-center justify-center gap-3 bg-card px-6 text-center"
            >
              <MapPinOff className="h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">{mapError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setMapError('')
                  setMapReady(false)
                  setRetrySeed((s) => s + 1)
                }}
              >
                Reîncearcă încărcarea hărții
              </Button>
            </div>
          )}
        </div>

        {/* Synchronized Property List Sidebar */}
        {sidebarOpen && (
          <aside
            aria-label="Lista proprietăților de pe hartă"
            className="flex h-[360px] lg:h-[620px] flex-col border-t lg:border-l lg:border-t-0 bg-card"
          >
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Oferte pe hartă ({visibleProperties.length})
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Selectează o ofertă pentru a o localiza pe hartă
                </p>
              </div>
              {appliedBounds && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetViewportFilter}
                  className="h-7 px-2 text-xs text-primary"
                >
                  Resetează zona
                </Button>
              )}
            </div>

            <ScrollArea className="flex-1">
              <div className="space-y-2.5 p-3">
                {visibleProperties.length === 0 ? (
                  <div className="py-10 text-center text-xs text-muted-foreground">
                    Nicio ofertă în această zonă. Mărește aria vizibilă sau resetează filtrele.
                  </div>
                ) : (
                  visibleProperties.map((item) => {
                    const typeInfo = TYPE_META[item.type] ?? TYPE_META.APARTMENT!
                    const isActive = activePinId === item.id
                    const cover = getPropertyImages(item)[0]

                    return (
                      <div
                        key={item.id}
                        id={`map-sidebar-card-${item.id}`}
                        onMouseEnter={() => setHoveredId(item.id)}
                        onMouseLeave={() => setHoveredId((curr) => (curr === item.id ? null : curr))}
                        className={`group rounded-xl border p-2.5 transition-all ${
                          isActive
                            ? 'border-primary bg-primary/5 shadow-xs'
                            : 'border-border/70 bg-background/60 hover:border-primary/40 hover:bg-accent/40'
                        }`}
                      >
                        <div className="flex gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleFocusPropertyFromList(item)}
                            aria-label={`Focalizează pe hartă: ${item.title}`}
                            className="relative h-20 w-24 shrink-0 overflow-hidden rounded-lg bg-muted text-left"
                          >
                            <Image
                              src={cover}
                              alt=""
                              fill
                              sizes="96px"
                              className="object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <span
                              className="absolute left-1.5 top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white"
                              style={{ backgroundColor: typeInfo.color }}
                            />
                          </button>

                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => handleFocusPropertyFromList(item)}
                              className="block w-full truncate text-left text-sm font-semibold text-foreground group-hover:text-primary transition-colors"
                            >
                              {item.title}
                            </button>

                            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="truncate">
                                {formatBucharestLocation(item.zone, item.sector)}
                              </span>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                                {item.areaSqm} m²
                              </Badge>
                              {item.rooms > 0 && (
                                <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                                  {item.rooms} cam.
                                </Badge>
                              )}
                              {item.featured && (
                                <Badge className="h-5 border-amber-200 bg-amber-100 px-1.5 text-[10px] text-amber-800 hover:bg-amber-100">
                                  <Star className="mr-0.5 h-2.5 w-2.5 fill-current" />
                                  Popular
                                </Badge>
                              )}
                            </div>

                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="text-xs font-bold tabular-nums text-primary">
                                {formatPrice(item.price, item.currency)}
                              </span>
                              <a
                                href={`/proprietati/${encodeURIComponent(item.slug)}`}
                                className="inline-flex items-center gap-0.5 text-xs font-medium text-foreground/80 hover:text-primary hover:underline"
                              >
                                Deschide
                                <ArrowRight className="h-3 w-3" aria-hidden="true" />
                              </a>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </ScrollArea>
          </aside>
        )}
      </div>
    </div>
  )
}
