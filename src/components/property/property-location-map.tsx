'use client'

import { useEffect, useRef, useState } from 'react'
import type { Map as LeafletMap } from 'leaflet'
import {
  Check,
  CircleAlert,
  Copy,
  ExternalLink,
  GraduationCap,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  ShoppingBag,
  TrainFront,
  Trees,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatBucharestLocation } from '@/lib/utils'
import { getNearbySearchUrl } from '@/lib/property-details'
import { stripDiacritics } from '@/lib/property-insights'
import type { Property } from '@/lib/types'
import { toast } from 'sonner'

const BUCHAREST_CENTER: [number, number] = [44.4356, 26.1025]

const ZONE_CENTERS: Record<string, [number, number]> = {
  dorobanti: [44.4594, 26.0958],
  victoriei: [44.4512, 26.0876],
  floreasca: [44.4754, 26.1025],
  aviatorilor: [44.4653, 26.0864],
  primaverii: [44.4614, 26.0851],
  herastrau: [44.4782, 26.0817],
  herestrau: [44.4782, 26.0817],
  baneasa: [44.4904, 26.0824],
  pipera: [44.5004, 26.1282],
  'barbu vacarescu': [44.4772, 26.1054],
  romana: [44.4462, 26.0969],
  universitate: [44.4356, 26.1027],
  unirii: [44.4274, 26.1033],
  centru: [44.4314, 26.1012],
  cotroceni: [44.4342, 26.0684],
  titan: [44.4194, 26.1547],
  militari: [44.4346, 26.0188],
  'drumul taberei': [44.4203, 26.0316],
}

const PIN_HTML = `
  <div style="width:38px;height:46px;filter:drop-shadow(0 6px 10px rgba(15,23,42,.32));transform:translateY(-2px)">
    <svg viewBox="0 0 36 44" width="38" height="46" aria-hidden="true">
      <path d="M18 1C8.6 1 1 8.6 1 18c0 12.3 17 25 17 25s17-12.7 17-25C35 8.6 27.4 1 18 1Z" fill="#047857" stroke="white" stroke-width="2.2"/>
      <circle cx="18" cy="18" r="6.5" fill="white"/>
      <circle cx="18" cy="18" r="3" fill="#047857"/>
    </svg>
  </div>`

function hasExactCoordinates(lat: number | null, lng: number | null): boolean {
  return lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)
}

interface PropertyLocationMapProps {
  property: Property
  embedded?: boolean
}

export function PropertyLocationMap({ property, embedded = false }: PropertyLocationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [scrollZoomEnabled, setScrollZoomEnabled] = useState(false)
  const [copiedAddress, setCopiedAddress] = useState(false)

  const exact = hasExactCoordinates(property.lat, property.lng)
  const zoneCenter = ZONE_CENTERS[stripDiacritics(property.zone)] || BUCHAREST_CENTER
  const targetCoords: [number, number] = exact
    ? [property.lat as number, property.lng as number]
    : zoneCenter
  const targetLat = targetCoords[0]
  const targetLng = targetCoords[1]

  const fullAddress = `${property.address}, ${formatBucharestLocation(property.zone, property.sector)}`
  const googleDirectionsUrl = exact
    ? `https://www.google.com/maps/dir/?api=1&destination=${targetLat},${targetLng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`
  const osmExternalUrl = `https://www.openstreetmap.org/?mlat=${targetLat}&mlon=${targetLng}#map=16/${targetLat}/${targetLng}`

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

        const map = L.map(container, {
          center: [targetLat, targetLng],
          zoom: exact ? 15 : 14,
          zoomControl: false,
          scrollWheelZoom: false,
        })
        mapRef.current = map

        L.control.zoom({ position: 'topright' }).addTo(map)
        L.tileLayer(
          process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
          {
            maxZoom: 19,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
          },
        ).addTo(map)

        // Subtle neighborhood radius ring
        L.circle([targetLat, targetLng], {
          radius: exact ? 320 : 650,
          color: '#047857',
          weight: 1.5,
          opacity: 0.45,
          fillColor: '#10b981',
          fillOpacity: 0.1,
        }).addTo(map)

        const icon = L.divIcon({
          html: PIN_HTML,
          className: 'hqs-property-detail-pin',
          iconSize: [38, 46],
          iconAnchor: [19, 45],
        })

        const marker = L.marker([targetLat, targetLng], {
          icon,
          keyboard: true,
          title: property.title,
        }).addTo(map)

        marker.bindTooltip(
          exact
            ? `${property.zone} · poziție orientativă proprietate`
            : `Zona ${property.zone} · poziția exactă se confirmă la vizionare`,
          { direction: 'top', offset: [0, -38] },
        )

        setMapError('')
        setMapReady(true)
        window.setTimeout(() => map.invalidateSize(), 60)
      })
      .catch((error) => {
        if (cancelled) return
        console.error('Property map initialization failed:', error)
        setMapReady(false)
        setMapError('Harta interactivă nu a putut fi inițializată în acest moment.')
      })

    return () => {
      cancelled = true
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
      }
    }
  }, [attempt, exact, property.title, property.zone, targetLat, targetLng])

  const handleRecenter = () => {
    mapRef.current?.flyTo([targetLat, targetLng], exact ? 16 : 14, { duration: 0.5 })
  }

  const toggleScrollZoom = () => {
    const map = mapRef.current
    if (!map) return
    if (scrollZoomEnabled) {
      map.scrollWheelZoom.disable()
      setScrollZoomEnabled(false)
    } else {
      map.scrollWheelZoom.enable()
      setScrollZoomEnabled(true)
    }
  }

  const handleCopyAddress = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return
    navigator.clipboard
      .writeText(fullAddress)
      .then(() => {
        setCopiedAddress(true)
        toast.success('Adresa a fost copiată în clipboard.')
        window.setTimeout(() => setCopiedAddress(false), 2200)
      })
      .catch(() => {
        toast.error('Adresa nu a putut fi copiată.')
      })
  }

  return (
    <div className="space-y-3.5">
      {/* Address & Quick Map Actions Header Card */}
      <div className={`flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${embedded ? 'bg-muted/20' : 'bg-card p-4'}`}>
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <MapPin className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-foreground">{fullAddress}</p>
              <Badge variant="outline" className="text-[11px]">
                {exact ? 'Reper cartografic activ' : 'Reper la nivel de zonă'}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {exact
                ? 'Cercul marchează perimetrul pietonal de ~4 minute în jurul proprietății.'
                : 'Poziția afișată indică centrul cartierului; adresa exactă este confirmată la programarea vizionării.'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleCopyAddress} className="h-8 gap-1.5 text-xs">
            {copiedAddress ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedAddress ? 'Copiată' : 'Copiază adresa'}
          </Button>
          <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
            <a href={googleDirectionsUrl} target="_blank" rel="noopener noreferrer">
              <Navigation className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Traseu
            </a>
          </Button>
        </div>
      </div>

      {/* Interactive Leaflet Map Surface */}
      <div className="relative overflow-hidden rounded-2xl border bg-muted shadow-xs">
        <div
          ref={containerRef}
          data-testid="property-detail-leaflet-map"
          className={embedded ? 'h-64 w-full sm:h-[310px]' : 'h-72 w-full sm:h-[360px]'}
          aria-label={`Hartă interactivă pentru ${property.title} în ${property.zone}`}
        />

        {!mapReady && !mapError ? (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-muted/90"
            role="status"
            aria-live="polite"
          >
            <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
            <p className="text-xs font-medium text-muted-foreground">Se încarcă harta cartierului {property.zone}…</p>
          </div>
        ) : null}

        {mapError ? (
          <div className="absolute inset-0 z-[510] flex flex-col items-center justify-center gap-3 bg-muted px-6 text-center">
            <CircleAlert className="h-7 w-7 text-amber-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">{mapError}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Poți deschide direct poziția în Google Maps sau OpenStreetMap.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setMapError('')
                  setMapReady(false)
                  setAttempt((n) => n + 1)
                }}
              >
                Reîncearcă harta
              </Button>
              <Button asChild size="sm">
                <a href={osmExternalUrl} target="_blank" rel="noopener noreferrer">
                  Deschide OpenStreetMap
                </a>
              </Button>
            </div>
          </div>
        ) : null}

        {mapReady && !mapError ? (
          <div className="pointer-events-none absolute bottom-3 left-3 z-[450] flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRecenter}
              className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-full border bg-background/95 px-3 text-xs font-medium text-foreground shadow-sm backdrop-blur-xs transition-colors hover:bg-background"
            >
              <LocateFixed className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Recentrează
            </button>
            <button
              type="button"
              onClick={toggleScrollZoom}
              aria-pressed={scrollZoomEnabled}
              className="pointer-events-auto hidden h-8 items-center gap-1.5 rounded-full border bg-background/95 px-3 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur-xs transition-colors hover:text-foreground sm:inline-flex"
            >
              {scrollZoomEnabled ? 'Zoom la scroll: activ' : 'Activează zoom la scroll'}
            </button>
          </div>
        ) : null}
      </div>

      {/* Points of Interest Discovery Grid */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <ProximityLink
          icon={TrainFront}
          title="Transport & Metrou"
          subtitle="Stații STB și magistrale"
          href={getNearbySearchUrl('stație metrou și transport public', property)}
        />
        <ProximityLink
          icon={GraduationCap}
          title="Școli & Grădinițe"
          subtitle="Instituții educaționale"
          href={getNearbySearchUrl('școli și grădinițe', property)}
        />
        <ProximityLink
          icon={Trees}
          title="Parcuri & Recreere"
          subtitle="Spații verzi apropiate"
          href={getNearbySearchUrl('parc', property)}
        />
        <ProximityLink
          icon={ShoppingBag}
          title="Magazine & Servicii"
          subtitle="Supermarketuri, farmacii"
          href={getNearbySearchUrl('supermarket și farmacie', property)}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Poziția cartografică și căutările de proximitate sunt orientative și se reconfirmă la vizionare.</span>
        <a
          href={osmExternalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
        >
          Vezi pe OpenStreetMap
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  )
}

function ProximityLink({
  icon: Icon,
  title,
  subtitle,
  href,
}: {
  icon: React.ElementType
  title: string
  subtitle: string
  href: string
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex items-center justify-between gap-2.5 rounded-xl border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-accent/50"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground group-hover:text-primary">{title}</p>
          <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </a>
  )
}
