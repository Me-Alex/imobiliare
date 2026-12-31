'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Heart, Scale, MapPin, CalendarCheck, Rotate3D } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store/use-app-store'
import { formatBucharestLocation, formatPrice, formatPricePerSqm } from '@/lib/utils'
import { useAuth } from '@/contexts/auth-context'
import { useCoinActions } from '@/hooks/use-coin-actions'
import { AuthRequiredDialog } from '@/components/dialogs/auth-required-dialog'
import { toast } from 'sonner'
import { FEATURED_DISCLOSURE, FEATURED_LABEL } from '@/lib/featured-disclosure'
import type { Property } from '@/lib/types'
import { getPropertyImages, parseGalleryUrls } from '@/lib/property-details'
import { blurForImageUrl } from '@/lib/gallery-blur'
import { FALLBACK_IMAGE_SRC, fallbackSrcFor } from '@/lib/image-processing'
import { recordFavoriteSnapshot } from '@/lib/shortlist'
import { useReducedData } from '@/hooks/use-reduced-data'
import { assessFreshness } from '@/lib/listing-freshness'

interface PropertyCardProps {
  property: Property
  viewMode?: 'grid' | 'list'
  eagerImage?: boolean
  priorityImage?: boolean
}

const typeLabels: Record<string, string> = {
  APARTMENT: 'Apartament',
  HOUSE: 'Casă',
  VILLA: 'Vilă',
  LAND: 'Teren',
  COMMERCIAL: 'Comercial',
}
const transactionLabels: Record<string, string> = {
  SALE: 'Vânzare',
  RENT: 'Închiriere',
}

function FavoriteButton({ isFav }: { isFav: boolean }) {
  return (
    <span className="inline-flex">
      <Heart className={`h-4 w-4 ${isFav ? 'fill-red-500 text-red-500' : ''}`} />
    </span>
  )
}

function freshnessLabel(createdAt: string): string | null {
  const days = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86_400_000)
  if (!Number.isFinite(days) || days < 0) return null
  if (days === 0) return 'Publicat azi'
  if (days === 1) return 'Publicat ieri'
  if (days < 30) return `Publicat acum ${days} zile`
  const months = Math.floor(days / 30)
  return months === 1 ? 'Publicat acum o lună' : `Publicat acum ${months} luni`
}

export function PropertyCard({ property, viewMode = 'grid', eagerImage = false, priorityImage = false }: PropertyCardProps) {
  const { favorites, compareList, toggleFavorite, toggleCompare, setVizionareProperty, navigateTo } = useAppStore()
  const { user, profile } = useAuth()
  const { onFavorite, onUnfavorite } = useCoinActions()
  const [authOpen, setAuthOpen] = useState(false)
  const [failedCover, setFailedCover] = useState<string | null>(null)
  const reducedData = useReducedData()
  const isFav = favorites.includes(property.id)
  const isCompare = compareList.includes(property.id)
  const coverImage = getPropertyImages(property)[0]
  const coverBlur = blurForImageUrl(
    parseGalleryUrls(property.galleryUrls),
    property.galleryBlurUrls,
    coverImage,
  )
  const propertyHref = `/proprietati/${encodeURIComponent(property.slug)}`

  const handleToggleFavorite = () => {
    const wasFavorite = favorites.includes(property.id)
    toggleFavorite(property.id)
    if (!wasFavorite) { recordFavoriteSnapshot(property); void onFavorite(property.id) }
    else void onUnfavorite(property.id)
  }

  const handleSchedule = () => {
    if (!user) {
      setAuthOpen(true)
      return
    }
    if (profile && !['CLIENT', 'OWNER'].includes(profile.role)) {
      toast.info('Programările noi sunt disponibile conturilor de client și proprietar.', {
        description: 'Poți administra vizionările existente din spațiul contului tău.',
      })
      navigateTo('vizionarile-mele')
      return
    }
    setVizionareProperty(property.id, property.title)
    sessionStorage.setItem('pm-route-viewing-context', JSON.stringify({
      propertyId: property.id,
      propertyTitle: property.title,
      propertySlug: property.slug,
    }))
    navigateTo('programare-vizionare')
    toast.success('Proprietatea a fost selectată.', {
      description: 'Alege data și ora vizionării. Agentul este alocat automat.',
    })
  }

  const isList = viewMode === 'list'

  return (
    <Card className={`group relative gap-0 overflow-hidden rounded-lg border py-0 shadow-none transition-colors hover:border-primary/50 ${isList ? 'md:flex-row' : 'h-full'}`}>
      <a href={propertyHref} className="absolute inset-0 z-10 rounded-lg focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        aria-label={`Vezi detaliile proprietății ${property.title}`}>
        <span className="sr-only">Vezi detaliile proprietății {property.title}</span>
      </a>
      <div className={`relative shrink-0 overflow-hidden bg-muted ${isList ? 'h-56 md:h-auto md:min-h-72 md:w-64' : 'aspect-[4/3]'}`}>
        {reducedData.ready && reducedData.enabled ? (
          <div role="img" aria-label={`Fotografie neîncărcată în modul date reduse: ${property.title}`}
            className="flex h-full w-full items-center justify-center bg-muted px-4 text-center text-xs text-muted-foreground">
            Fotografie neîncărcată — mod date reduse
          </div>
        ) : (
        <Image src={failedCover === coverImage ? FALLBACK_IMAGE_SRC : coverImage} alt="" fill loading={eagerImage ? 'eager' : 'lazy'}
          {...(coverBlur && failedCover !== coverImage
            ? { placeholder: 'blur' as const, blurDataURL: coverBlur }
            : {})}
          onError={() => { if (fallbackSrcFor(coverImage)) setFailedCover(coverImage) }}
          fetchPriority={priorityImage ? 'high' : 'auto'}
          sizes={isList ? '(min-width: 768px) 16rem, 100vw' : '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw'}
          className="object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.03]" />
        )}
        <div className="pointer-events-none absolute left-3 top-3 right-16 flex flex-wrap gap-2">
          <Badge className="border-border bg-card text-foreground">{transactionLabels[property.transaction] || property.transaction}</Badge>
          {Boolean(property.featured) && <Badge className="border-0 bg-primary text-primary-foreground" title={FEATURED_DISCLOSURE}>{FEATURED_LABEL}</Badge>}
          {property.isDemo && <Badge className="border-0 bg-amber-700 text-white">Demo</Badge>}
        </div>
        <Button variant="secondary" size="icon" className="absolute right-3 top-3 z-20 h-10 w-10 rounded-md border bg-card text-foreground hover:bg-accent"
          onClick={handleToggleFavorite} aria-pressed={isFav}
          aria-label={isFav ? 'Șterge de la favorite' : 'Adaugă la favorite'}>
          <FavoriteButton isFav={isFav} />
        </Button>
        {property.virtualTour && (
          <div className="pointer-events-none absolute bottom-3 left-3">
            <Badge className="gap-1 border-0 bg-foreground text-background"><Rotate3D className="h-3.5 w-3.5" />{property.virtualTour.isDemo ? 'Tur demo' : 'Tur 360°'}</Badge>
          </div>
        )}
      </div>
      <CardContent className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <p className="text-2xl font-semibold tracking-tight tabular-nums">{formatPrice(property.price)}{property.transaction === 'RENT' && <span className="ml-1 text-sm font-normal text-muted-foreground">/ lună</span>}</p>
          {Boolean(property.pricePerSqm) && <p className="text-sm text-muted-foreground tabular-nums">{formatPricePerSqm(property.pricePerSqm!)}</p>}
        </div>
        <h3 className="mt-3 line-clamp-2 text-base font-semibold leading-6 transition-colors group-hover:text-primary">{property.title}</h3>
        <p className="mt-1 flex items-start gap-1.5 text-sm leading-6 text-muted-foreground">
          <MapPin className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />{formatBucharestLocation(property.zone, property.sector)}
        </p>
        <p className="mt-3 flex flex-wrap gap-x-2 gap-y-1 border-y py-2.5 text-sm tabular-nums">
          <span>{typeLabels[property.type] || property.type}</span>
          {property.type !== 'LAND' && <><span aria-hidden="true" className="text-muted-foreground">·</span><span>{property.rooms} camere</span></>}
          <span aria-hidden="true" className="text-muted-foreground">·</span>
          <span>{property.areaSqm} m²</span>
          {property.type !== 'LAND' && property.floor !== null && <><span aria-hidden="true" className="text-muted-foreground">·</span><span>etaj {property.floor}</span></>}
          {property.type !== 'LAND' && <><span aria-hidden="true" className="text-muted-foreground">·</span><span>{property.bathrooms} {property.bathrooms === 1 ? 'baie' : 'băi'}</span></>}
          {property.yearBuilt && <><span aria-hidden="true" className="text-muted-foreground">·</span><span>{property.yearBuilt}</span></>}
        </p>
        {freshnessLabel(property.createdAt) && (
          <p className="mt-2 text-xs text-muted-foreground">{freshnessLabel(property.createdAt)}{property.isDemo ? ' · anunț demonstrativ' : ''}</p>
        )}
        {(() => {
          const freshness = assessFreshness(property)
          if (freshness.state === 'demo' || freshness.state === 'recent') return null
          return (
            <p className={`mt-1 text-xs ${freshness.state === 'confirmed' ? 'text-emerald-700 dark:text-emerald-400' : 'font-medium text-amber-700 dark:text-amber-400'}`} title={freshness.detail}>
              {freshness.label}
              {freshness.ageDays !== null ? ` · acum ${freshness.ageDays} zile` : ''}
            </p>
          )
        })()}
        <div className="relative z-20 mt-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" className="h-10 flex-1 gap-2" onClick={handleSchedule}><CalendarCheck className="h-4 w-4" />Vizionare</Button>
          <Button variant={isCompare ? 'secondary' : 'ghost'} className="h-10 gap-2" onClick={() => toggleCompare(property.id)} aria-pressed={isCompare}>
            <Scale className="h-4 w-4" />{isCompare ? 'Adăugată' : 'Compară'}
          </Button>
        </div>
      </CardContent>
      <AuthRequiredDialog open={authOpen} onOpenChange={setAuthOpen} actionLabel="Programează o vizionare"
        actionIcon={CalendarCheck} returnPage="programare-vizionare"
        returnContext={{ vizionarePropertyId: property.id, vizionarePropertyTitle: property.title, fromProperty: property.slug }} />
    </Card>
  )
}
