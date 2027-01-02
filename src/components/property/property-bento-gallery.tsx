'use client'

import { useState, type KeyboardEvent } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Facebook,
  Grid2x2,
  Heart,
  Home,
  Images,
  Link2,
  Mail,
  Maximize2,
  MessageCircle,
  Rotate3D,
  Scale,
  Send,
  Share2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { PageContainer } from '@/components/layout/page-shell'
import { VirtualTourViewer } from '@/components/property/virtual-tour-viewer'
import { getPropertyImages, PROPERTY_TYPE_LABELS, TRANSACTION_LABELS } from '@/lib/property-details'
import { formatPrice } from '@/lib/utils'
import type { Property } from '@/lib/types'
import type { LightboxMediaMode, LightboxOptions } from '@/store/slices/ui'

interface PropertyBentoGalleryProps {
  property: Property
  isFavorite: boolean
  isCompared: boolean
  activeMedia?: LightboxMediaMode
  onMediaChange?: (mode: LightboxMediaMode) => void
  onBack: () => void
  onNavigateHome: () => void
  onNavigateZone: () => void
  onToggleFavorite: () => void
  onToggleCompare: () => void
  onOpenLightbox: (images: string[], index: number, options?: LightboxOptions) => void
}

export function PropertyBentoGallery({
  property,
  isFavorite,
  isCompared,
  activeMedia,
  onMediaChange,
  onBack,
  onNavigateHome,
  onNavigateZone,
  onToggleFavorite,
  onToggleCompare,
  onOpenLightbox,
}: PropertyBentoGalleryProps) {
  const images = getPropertyImages(property)
  const hasTour = Boolean(property.virtualTour)
  const [mobileIndex, setMobileIndex] = useState(0)
  const [copiedLink, setCopiedLink] = useState(false)
  const [internalMedia, setInternalMedia] = useState<LightboxMediaMode>('photos')
  const [activeSceneId, setActiveSceneId] = useState<string | null>(
    property.virtualTour?.entrySceneId || property.virtualTour?.scenes[0]?.id || null,
  )

  const mediaMode: LightboxMediaMode =
    hasTour && (activeMedia ?? internalMedia) === 'tour' ? 'tour' : 'photos'

  const setMediaMode = (nextMode: LightboxMediaMode) => {
    setInternalMedia(nextMode)
    onMediaChange?.(nextMode)
  }

  const typeLabel = PROPERTY_TYPE_LABELS[property.type] || property.type
  const transactionLabel = TRANSACTION_LABELS[property.transaction] || property.transaction
  const tourLabel = property.virtualTour?.isDemo ? 'Tur 360° demo' : 'Tur 360°'
  const formattedPrice = formatPrice(property.price, property.currency)
  const shareUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://hqsimobiliare.ro'}/proprietati/${encodeURIComponent(property.slug)}`
  const shareTitle = `${property.title} — ${formattedPrice}`
  const shareText = `${property.title} (${formattedPrice}) · ${property.address}, ${property.zone}\n${shareUrl}`

  const handleCopyShareLink = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return
    navigator.clipboard
      .writeText(shareUrl)
      .then(() => {
        setCopiedLink(true)
        toast.success('Link copiat în clipboard.')
        window.setTimeout(() => setCopiedLink(false), 2200)
      })
      .catch(() => {
        toast.error('Nu am putut copia linkul.')
      })
  }

  const openShareTarget = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer,width=600,height=520')
  }

  const openPhotoLightbox = (index: number) => {
    onOpenLightbox(images, index, {
      virtualTour: property.virtualTour ?? null,
      mode: 'photos',
      sceneId: activeSceneId,
      title: property.title,
    })
  }

  const openTourLightbox = () => {
    onOpenLightbox(images, mobileIndex, {
      virtualTour: property.virtualTour ?? null,
      mode: 'tour',
      sceneId: activeSceneId,
      title: property.title,
    })
  }

  const nextMobile = () => setMobileIndex((idx) => (idx + 1) % images.length)
  const prevMobile = () => setMobileIndex((idx) => (idx - 1 + images.length) % images.length)

  const handleHeroKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight' && images.length > 1) {
      event.preventDefault()
      nextMobile()
    } else if (event.key === 'ArrowLeft' && images.length > 1) {
      event.preventDefault()
      prevMobile()
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openPhotoLightbox(mobileIndex)
    }
  }

  return (
    <section
      id="galerie-proprietate"
      className="scroll-mt-20 border-b bg-muted/20 pb-5 pt-4 sm:pb-6 sm:pt-5"
      aria-label="Navigare și galerie foto proprietate"
    >
      <PageContainer>
        {/* Top navigation breadcrumb + gallery media switcher + quick actions */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onBack}
              className="h-8 gap-1.5 rounded-full bg-background px-3 text-xs font-medium text-foreground shadow-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Proprietăți
            </Button>

            <nav aria-label="Fir de navigare" className="hidden min-w-0 items-center gap-1.5 sm:flex">
              <button
                type="button"
                onClick={onNavigateHome}
                className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
              >
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Acasă</span>
              </button>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-50" aria-hidden="true" />
              <button
                type="button"
                onClick={onNavigateZone}
                className="transition-colors hover:text-foreground"
              >
                {property.zone}
              </button>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-50" aria-hidden="true" />
              <span className="max-w-[260px] truncate font-medium text-foreground lg:max-w-[380px]" aria-current="page">
                {property.title}
              </span>
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasTour ? (
              <div
                role="group"
                aria-label="Mod afișare galerie"
                className="inline-flex h-8 items-center rounded-full border bg-background p-0.5 shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => setMediaMode('photos')}
                  aria-pressed={mediaMode === 'photos'}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${
                    mediaMode === 'photos'
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Images className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Foto ({images.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMediaMode('tour')}
                  aria-pressed={mediaMode === 'tour'}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${
                    mediaMode === 'tour'
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-primary hover:bg-primary/10'
                  }`}
                >
                  <Rotate3D className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tourLabel}</span>
                </button>
              </div>
            ) : null}

            <Button
              type="button"
              variant={isFavorite ? 'default' : 'outline'}
              size="sm"
              onClick={onToggleFavorite}
              aria-pressed={isFavorite}
              className="h-8 gap-1.5 rounded-full text-xs"
            >
              <Heart className={`h-3.5 w-3.5 ${isFavorite ? 'fill-current' : ''}`} aria-hidden="true" />
              {isFavorite ? 'Salvat' : 'Salvează'}
            </Button>

            <Button
              type="button"
              variant={isCompared ? 'secondary' : 'outline'}
              size="sm"
              onClick={onToggleCompare}
              aria-pressed={isCompared}
              className="h-8 gap-1.5 rounded-full text-xs"
            >
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              {isCompared ? 'În comparație' : 'Compară'}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 rounded-full text-xs"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Distribuie</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48 rounded-xl p-1.5">
                <DropdownMenuItem onClick={handleCopyShareLink} className="gap-2 rounded-lg text-xs">
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Link2 className="h-3.5 w-3.5 text-primary" />}
                  <span>{copiedLink ? 'Link copiat' : 'Copiază linkul'}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => openShareTarget(`https://wa.me/?text=${encodeURIComponent(shareText)}`)}
                  className="gap-2 rounded-lg text-xs"
                >
                  <MessageCircle className="h-3.5 w-3.5 text-primary" />
                  <span>WhatsApp</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    openShareTarget(
                      `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareTitle)}`,
                    )
                  }
                  className="gap-2 rounded-lg text-xs"
                >
                  <Send className="h-3.5 w-3.5 text-primary" />
                  <span>Telegram</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    openShareTarget(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`)
                  }
                  className="gap-2 rounded-lg text-xs"
                >
                  <Facebook className="h-3.5 w-3.5 text-primary" />
                  <span>Facebook</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    window.open(
                      `mailto:?subject=${encodeURIComponent(`Proprietate HQS: ${property.title}`)}&body=${encodeURIComponent(shareText)}`,
                      '_self',
                    )
                  }}
                  className="gap-2 rounded-lg text-xs"
                >
                  <Mail className="h-3.5 w-3.5 text-primary" />
                  <span>Email</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Inline 360° Virtual Tour Mode — occupies the exact gallery frame with zero extra page height */}
        {mediaMode === 'tour' && property.virtualTour ? (
          <div className="relative aspect-[4/3] min-h-[300px] overflow-hidden rounded-2xl border bg-slate-950 shadow-xs sm:aspect-[16/10] lg:aspect-auto lg:h-[440px] xl:h-[480px]">
            <VirtualTourViewer
              tour={property.virtualTour}
              activeSceneId={activeSceneId ?? undefined}
              onSceneChange={(sceneId) => setActiveSceneId(sceneId)}
              showSceneSelector
              title={`Tur virtual pentru ${property.title}`}
              className="h-full min-h-0 w-full"
            />

            {/* Top-right floating gallery controls inside the 360° frame */}
            <div className="pointer-events-none absolute right-3 top-3 z-30 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMediaMode('photos')}
                className="pointer-events-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/85 px-3.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition-colors hover:bg-slate-900"
              >
                <Images className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Fotografii ({images.length})</span>
              </button>
              <button
                type="button"
                onClick={openTourLightbox}
                aria-label="Deschide turul 360° pe tot ecranul"
                className="pointer-events-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-white/95 px-3.5 text-xs font-semibold text-slate-950 shadow-lg transition-colors hover:bg-white"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Ecran complet</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile & Tablet Interactive Photo Carousel (< lg) */}
            <div className="lg:hidden">
              <div
                role="button"
                tabIndex={0}
                onKeyDown={handleHeroKeyDown}
                onClick={() => openPhotoLightbox(mobileIndex)}
                aria-label={`Deschide galeria foto pentru ${property.title}`}
                className="group relative aspect-[4/3] overflow-hidden rounded-2xl border bg-muted shadow-xs sm:aspect-[16/10]"
              >
                <img
                  src={images[mobileIndex]}
                  alt={`${property.title} — fotografia ${mobileIndex + 1} din ${images.length}`}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15" />

                <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                  <Badge className="border-0 bg-white/95 text-slate-900 shadow-xs">{transactionLabel}</Badge>
                  <Badge className="border-0 bg-black/55 text-white backdrop-blur-xs">{typeLabel}</Badge>
                </div>

                <div className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-xs font-medium text-white tabular-nums backdrop-blur-xs">
                  {mobileIndex + 1} / {images.length}
                </div>

                {images.length > 1 ? (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="absolute left-3 top-1/2 z-10 h-9 w-9 -translate-y-1/2 rounded-full border-0 bg-white/90 text-slate-900 shadow-sm hover:bg-white"
                      onClick={(e) => {
                        e.stopPropagation()
                        prevMobile()
                      }}
                      aria-label="Fotografia precedentă"
                    >
                      <ChevronLeft className="h-4.5 w-4.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="absolute right-3 top-1/2 z-10 h-9 w-9 -translate-y-1/2 rounded-full border-0 bg-white/90 text-slate-900 shadow-sm hover:bg-white"
                      onClick={(e) => {
                        e.stopPropagation()
                        nextMobile()
                      }}
                      aria-label="Fotografia următoare"
                    >
                      <ChevronRight className="h-4.5 w-4.5" />
                    </Button>
                  </>
                ) : null}

                <div className="absolute inset-x-3 bottom-3 z-10 flex items-center justify-between gap-2">
                  {hasTour ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setMediaMode('tour')
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-95"
                    >
                      <Rotate3D className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tourLabel}</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      openPhotoLightbox(mobileIndex)
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/95 px-3 text-xs font-semibold text-slate-900 shadow-sm transition-colors hover:bg-white"
                  >
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Toate ({images.length})
                  </button>
                </div>
              </div>
            </div>

            {/* Desktop Editorial Bento Grid (>= lg) */}
            <div className="hidden lg:block">
              {images.length >= 3 ? (
                <div className="relative grid h-[440px] grid-cols-12 gap-3 overflow-hidden rounded-2xl xl:h-[480px]">
                  {/* Primary Hero Tile */}
                  <button
                    type="button"
                    onClick={() => openPhotoLightbox(0)}
                    aria-label={`Deschide fotografia principală pentru ${property.title}`}
                    className="group relative col-span-7 h-full overflow-hidden rounded-l-2xl border bg-muted text-left focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <img
                      src={images[0]}
                      alt={`${property.title} — vedere principală`}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" />
                    <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2">
                      <Badge className="border-0 bg-white/95 text-slate-900 shadow-xs">{transactionLabel}</Badge>
                      <Badge className="border-0 bg-black/55 text-white backdrop-blur-xs">{typeLabel}</Badge>
                    </div>
                  </button>

                  {/* Right Stacked Bento Tiles */}
                  <div className="col-span-5 grid h-full grid-rows-2 gap-3">
                    <button
                      type="button"
                      onClick={() => openPhotoLightbox(1)}
                      aria-label={`Deschide fotografia 2 pentru ${property.title}`}
                      className="group relative h-full overflow-hidden rounded-tr-2xl border bg-muted focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <img
                        src={images[1]}
                        alt={`${property.title} — fotografia 2`}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/10" />
                    </button>

                    {images.length >= 4 ? (
                      <div className="grid h-full grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => openPhotoLightbox(2)}
                          aria-label={`Deschide fotografia 3 pentru ${property.title}`}
                          className="group relative h-full overflow-hidden border bg-muted focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <img
                            src={images[2]}
                            alt={`${property.title} — fotografia 3`}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => openPhotoLightbox(3)}
                          aria-label={`Deschide galeria completă cu ${images.length} fotografii`}
                          className="group relative h-full overflow-hidden rounded-br-2xl border bg-muted focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <img
                            src={images[3]}
                            alt={`${property.title} — fotografia 4`}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                          />
                          {images.length > 4 ? (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-base font-semibold text-white backdrop-blur-[1px] transition-colors group-hover:bg-black/60">
                              +{images.length - 3} fotografii
                            </div>
                          ) : null}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openPhotoLightbox(2)}
                        aria-label={`Deschide fotografia 3 pentru ${property.title}`}
                        className="group relative h-full overflow-hidden rounded-br-2xl border bg-muted focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <img
                          src={images[2]}
                          alt={`${property.title} — fotografia 3`}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/10" />
                      </button>
                    )}
                  </div>

                  {/* Floating Bottom Overlay Control */}
                  <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => openPhotoLightbox(0)}
                      className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-full border border-black/10 bg-white/95 px-4 text-xs font-semibold text-slate-900 shadow-md backdrop-blur-xs transition-colors hover:bg-white"
                    >
                      <Grid2x2 className="h-4 w-4" aria-hidden="true" />
                      Vezi toate cele {images.length} fotografii
                    </button>
                  </div>
                </div>
              ) : images.length === 2 ? (
                <div className="relative grid h-[430px] grid-cols-12 gap-3 overflow-hidden rounded-2xl">
                  <button
                    type="button"
                    onClick={() => openPhotoLightbox(0)}
                    aria-label={`Deschide fotografia 1 pentru ${property.title}`}
                    className="group relative col-span-7 h-full overflow-hidden rounded-l-2xl border bg-muted focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <img
                      src={images[0]}
                      alt={`${property.title} — fotografia 1`}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" />
                    <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2">
                      <Badge className="border-0 bg-white/95 text-slate-900 shadow-xs">{transactionLabel}</Badge>
                      <Badge className="border-0 bg-black/55 text-white backdrop-blur-xs">{typeLabel}</Badge>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => openPhotoLightbox(1)}
                    aria-label={`Deschide fotografia 2 pentru ${property.title}`}
                    className="group relative col-span-5 h-full overflow-hidden rounded-r-2xl border bg-muted focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <img
                      src={images[1]}
                      alt={`${property.title} — fotografia 2`}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </button>

                  <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => openPhotoLightbox(0)}
                      className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-full border border-black/10 bg-white/95 px-4 text-xs font-semibold text-slate-900 shadow-md backdrop-blur-xs transition-colors hover:bg-white"
                    >
                      <Maximize2 className="h-4 w-4" aria-hidden="true" />
                      Deschide galeria (2 fotografii)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative h-[420px] overflow-hidden rounded-2xl border bg-muted">
                  <button
                    type="button"
                    onClick={() => openPhotoLightbox(0)}
                    aria-label={`Mărește fotografia pentru ${property.title}`}
                    className="group relative h-full w-full focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <img
                      src={images[0]}
                      alt={property.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" />
                  </button>
                  <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2">
                    <Badge className="border-0 bg-white/95 text-slate-900 shadow-xs">{transactionLabel}</Badge>
                    <Badge className="border-0 bg-black/55 text-white backdrop-blur-xs">{typeLabel}</Badge>
                  </div>
                  <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => openPhotoLightbox(0)}
                      className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-full bg-white/95 px-4 text-xs font-semibold text-slate-900 shadow-md transition-colors hover:bg-white"
                    >
                      <Maximize2 className="h-4 w-4" aria-hidden="true" />
                      Mărește fotografia
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* Mobile & Tablet Unified Thumbnail Strip (360° tile + photos) */}
        {(images.length > 1 || hasTour) ? (
          <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1 lg:hidden">
            {hasTour ? (
              <button
                type="button"
                onClick={() => setMediaMode('tour')}
                aria-label="Selectează turul virtual 360°"
                aria-current={mediaMode === 'tour'}
                className={`flex h-14 w-20 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border-2 bg-slate-950 text-[11px] font-semibold text-white transition-all ${
                  mediaMode === 'tour'
                    ? 'border-primary ring-2 ring-primary/25'
                    : 'border-transparent opacity-85 hover:opacity-100'
                }`}
              >
                <Rotate3D className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                <span>360°</span>
              </button>
            ) : null}

            {images.map((img, idx) => (
              <button
                key={`${img}-${idx}`}
                type="button"
                onClick={() => {
                  setMobileIndex(idx)
                  setMediaMode('photos')
                }}
                aria-label={`Selectează fotografia ${idx + 1}`}
                aria-current={mediaMode === 'photos' && idx === mobileIndex}
                className={`h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition-all ${
                  mediaMode === 'photos' && idx === mobileIndex
                    ? 'border-primary ring-2 ring-primary/20'
                    : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              >
                <img src={img} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        ) : null}
      </PageContainer>
    </section>
  )
}
