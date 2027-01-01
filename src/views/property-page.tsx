'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Bath,
  BedDouble,
  Building,
  CalendarCheck,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Heart,
  History,
  ImageOff,
  Info,
  Mail,
  MapPin,
  Maximize2,
  MessageSquare,
  Scale,
  SearchX,
  ShieldCheck,
  Play,
  Rotate3D,
  Star,
  Wrench,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { useAppStore } from '@/store/use-app-store'
import { useAuth } from '@/contexts/auth-context'
import { useCoinActions } from '@/hooks/use-coin-actions'
import { recordFavoriteSnapshot } from '@/lib/shortlist'
import { useProperties, useProperty } from '@/hooks/use-properties'
import { PropertyShareButtons } from '@/components/property/property-share-buttons'
import {
  AffordabilityBlock,
  DocumentsReadiness,
  PriceContextBlock,
  TrustChecklist,
} from '@/components/property/listing-trust'
import { ListingHistoryTimeline } from '@/components/property/listing-history-timeline'
import { OfferCostsCalculator } from '@/components/property/offer-costs-calculator'
import { RentVsBuyCalculator } from '@/components/property/rent-vs-buy-calculator'
import { transactionKind } from '@/lib/zone-evidence'
import { PropertyCard } from '@/components/property/property-card'
import { FallbackImage } from '@/components/property/fallback-image'
import { blurForImageUrl } from '@/lib/gallery-blur'
import { OsmNearby } from '@/components/osm-nearby'
import { CommuteDetail } from '@/components/property/commute-panel'
import dynamic from 'next/dynamic'
import { AgentProfileLink } from '@/components/agent-profile-link'
import { assessFreshness } from '@/lib/listing-freshness'
import { ReportListingButton } from '@/components/property/report-listing-button'
import { ContactRevealButton } from '@/components/contact-reveal-button'
import { AuthRequiredDialog } from '@/components/dialogs/auth-required-dialog'

import { formatBucharestLocation, formatPrice, formatPricePerSqm } from '@/lib/utils'
import {
  formatPropertyUpdatedAt,
  getMapEmbedUrl,
  getPropertyFeatures,
  getPropertyImages,
  parseGalleryUrls,
  PROPERTY_TYPE_LABELS,
  TRANSACTION_LABELS,
} from '@/lib/property-details'
import type { Property } from '@/lib/types'
import { getRelatedListings } from '@/lib/search-ranking'
import { virtualTourProviderLabel } from '@/lib/virtual-tours'
import { recordPropertyView } from '@/lib/transaction-workspace'
import { emitFunnelEvent } from '@/lib/funnel-client'
import { contactCtaAvailable, listingCtaState } from '@/lib/conversion-friction'
import { FEATURED_DISCLOSURE, FEATURED_LABEL } from '@/lib/featured-disclosure'
import { useReducedData } from '@/hooks/use-reduced-data'
import {
  galleryMediaMode,
  resolveSwipe,
  shouldRenderGalleryThumbnailImages,
  stepGalleryIndex,
  type SwipePoint,
} from '@/lib/mobile-ux'

// Phase 68: contact dialog (zod + react-hook-form) and the virtual-tour
// viewer load on demand; neither is needed to read the listing.
const ContactFormDialog = dynamic(() => import('@/components/dialogs/contact-form-dialog').then((m) => m.ContactFormDialog))
const VirtualTourViewer = dynamic(() => import('@/components/property/virtual-tour-viewer').then((m) => m.VirtualTourViewer))

interface PropertyPageProps {
  initialSlug?: string
  initialProperty?: Property
  standalone?: boolean
}

type ContactIntent = 'general' | 'documents'

export function PropertyPage({ initialSlug, initialProperty, standalone = false }: PropertyPageProps = {}) {
  const {
    selectedPropertySlug,
    favorites,
    compareList,
    toggleFavorite,
    toggleCompare,
    setVizionareProperty,
    navigateTo,
    setSelectedPropertySlug,
    setLightbox,
    commuteDestination,
    commuteDestination2,
  } = useAppStore()
  const { user, profile } = useAuth()
  const { onFavorite, onUnfavorite } = useCoinActions()
  const [authDialogOpen, setAuthDialogOpen] = useState(false)
  const [contactOpen, setContactOpen] = useState(false)
  const [contactMounted, setContactMounted] = useState(false)
  const [contactIntent, setContactIntent] = useState<ContactIntent>('general')
  const [virtualTourOpen, setVirtualTourOpen] = useState(false)

  const slug = initialSlug || selectedPropertySlug
  const { data: property, isLoading, isError } = useProperty(slug, initialProperty)
  const { data: candidateProperties = [] } = useProperties()
  const propertyId = property?.id

  useEffect(() => {
    if (propertyId) void recordPropertyView(propertyId)
  }, [propertyId])

  // Phase 87 funnel: real listings only — demo views never enter the
  // aggregate. Dedupe key stays local; nothing identifying is sent.
  const funnelListingId = property && !property.isDemo ? property.id : null
  useEffect(() => {
    if (funnelListingId) emitFunnelEvent('listing_viewed', funnelListingId)
  }, [funnelListingId])

  const relatedListings = useMemo(
    () => property ? getRelatedListings(property, candidateProperties) : [],
    [candidateProperties, property],
  )

  if (isLoading) return <PropertyPageSkeleton />
  if (isError || !property) return <PropertyUnavailable standalone={standalone} />

  const isFav = favorites.includes(property.id)
  const isCompare = compareList.includes(property.id)
  // Phase 88: explicit CTA state — demo/staff explain themselves
  // instead of offering a dead-end or silently hiding the button.
  const ctaState = listingCtaState({ isDemo: Boolean(property.isDemo), role: profile?.role ?? null })
  const canRequestViewing = ctaState.kind === 'schedule'
  const canContact = contactCtaAvailable({ isDemo: Boolean(property.isDemo), role: profile?.role ?? null })
  const typeLabel = PROPERTY_TYPE_LABELS[property.type] || property.type
  const transactionLabel = TRANSACTION_LABELS[property.transaction] || property.transaction
  const features = getPropertyFeatures(property)

  const handleBack = () => {
    setSelectedPropertySlug(null)
    if (standalone) {
      window.location.assign('/proprietati')
      return
    }
    navigateTo('proprietati')
  }

  const handleToggleFavorite = () => {
    const wasFavorite = favorites.includes(property.id)
    toggleFavorite(property.id)
    if (!wasFavorite) { recordFavoriteSnapshot(property); void onFavorite(property.id) }
    else void onUnfavorite(property.id)
  }

  const handleSchedule = () => {
    if (!canRequestViewing) return
    if (!user) {
      setAuthDialogOpen(true)
      return
    }

    setVizionareProperty(property.id, property.title)
    sessionStorage.setItem('pm-route-viewing-context', JSON.stringify({
      propertyId: property.id,
      propertyTitle: property.title,
      propertySlug: property.slug,
    }))
    navigateTo('programare-vizionare')
  }

  const openContact = (intent: ContactIntent = 'general') => {
    if (!property.isDemo) emitFunnelEvent('contact_started')
    setContactIntent(intent)
    setContactMounted(true)
    setContactOpen(true)
  }

  const contactMessage = contactIntent === 'documents'
    ? `Bună ziua, doresc planul proprietății și informații despre documentele disponibile pentru „${property.title}”.`
    : `Bună ziua, sunt interesat(ă) de proprietatea „${property.title}” și doresc mai multe detalii.`

  return (
    <div className="min-h-[calc(100vh-4rem)] pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-0">
      <PropertyGallery
        key={property.id}
        property={property}
        onLightbox={(images, index) => setLightbox(images, index)}
        onBack={handleBack}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-8">
            <header>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{typeLabel}</Badge>
                <Badge variant="secondary">{transactionLabel}</Badge>
                {property.featured && (
                  <Badge className="gap-1 border-0 bg-primary text-primary-foreground" title={FEATURED_DISCLOSURE}>
                    <Star className="h-3 w-3" /> {FEATURED_LABEL}
                  </Badge>
                )}
                {property.isDemo ? (
                  <Badge className="gap-1 border-0 bg-amber-700 text-white">Demo · anunț demonstrativ</Badge>
                ) : (
                  <Badge variant="outline" className="gap-1 border-primary/40 text-primary">
                    <CheckCircle2 className="h-3 w-3" /> Anunț activ
                  </Badge>
                )}
                {property.virtualTour ? (
                  <Badge variant="secondary" className="gap-1 text-primary">
                    <Rotate3D className="h-3 w-3" /> {property.virtualTour.isDemo ? 'Tur virtual demo' : 'Tur virtual'}
                  </Badge>
                ) : null}
              </div>
              <h1 className="font-display text-3xl font-medium tracking-tight lg:text-4xl">{property.title}</h1>
              <div className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground sm:text-base">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{property.address}, {formatBucharestLocation(property.zone, property.sector)}</span>
              </div>
            </header>

            <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
              <div>
                <div className="font-display text-3xl font-medium tabular-nums text-foreground sm:text-4xl">
                  {formatPrice(property.price, property.currency)}
                </div>
                {property.transaction === 'RENT' || property.transaction === 'INCHIRIERE' || property.transaction === 'Inchiriere' ? (
                  <p className="mt-1 text-xs text-muted-foreground">pe lună, dacă anunțul nu precizează altfel</p>
                ) : null}
              </div>
              {property.pricePerSqm ? (
                <div className="pb-1 text-sm tabular-nums text-muted-foreground">{formatPricePerSqm(property.pricePerSqm)}</div>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricCard icon={BedDouble} label="Camere" value={property.rooms ? String(property.rooms) : '—'} />
              <MetricCard icon={Maximize2} label="Suprafață utilă" value={`${property.areaSqm} m²`} />
              <MetricCard icon={Bath} label="Băi" value={property.bathrooms ? String(property.bathrooms) : '—'} />
              <MetricCard icon={Building} label="Etaj" value={property.floor === null ? '—' : String(property.floor)} />
            </div>

            <Section title="Descriere">
              <p className="whitespace-pre-line text-sm leading-7 text-muted-foreground sm:text-base">
                {property.description}
              </p>
            </Section>

            {property.virtualTour ? (
              <Section title="Explorează proprietatea de oriunde" icon={Rotate3D}>
                <div className="rounded-lg border border-border bg-card p-6 shadow-none sm:p-8">
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="max-w-xl">
                      <Badge variant="outline" className="text-primary">
                        {property.virtualTour.isDemo ? 'Demonstrație 360°' : virtualTourProviderLabel(property.virtualTour.provider)}
                      </Badge>
                      <h3 className="mt-3 font-display text-xl font-medium sm:text-2xl">
                        {property.virtualTour.isDemo ? 'Tur virtual demonstrativ' : 'Tur virtual interactiv'}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {property.virtualTour.isDemo
                          ? 'Deplasează-te între camere într-un tur 360° complet. Imaginile sunt sintetice și nu reprezintă interiorul real al proprietății.'
                          : 'Parcurge camerele în format 360°, verifică spațiul și pregătește întrebările înainte de vizionarea fizică.'}
                      </p>
                      {property.virtualTour.provider === 'NATIVE' ? (
                        <p className="mt-2 text-xs tabular-nums text-muted-foreground">
                          {property.virtualTour.isDemo
                            ? `${property.virtualTour.scenes.length} camere demonstrative conectate`
                            : `${property.virtualTour.scenes.length} camere conectate`}
                        </p>
                      ) : null}
                    </div>
                    <Button type="button" size="lg" className="shrink-0 gap-2" onClick={() => setVirtualTourOpen(true)}>
                      <Play className="h-4 w-4 fill-current" /> Pornește turul
                    </Button>
                  </div>
                </div>
              </Section>
            ) : null}

            <Section title="Dotări și facilități" icon={Wrench}>
              {features.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {features.map((feature) => (
                    <div key={feature.label} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-none">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent">
                        {feature.category === 'Acces' ? <Car className="h-4 w-4 text-primary" /> : <CheckCircle2 className="h-4 w-4 text-primary" />}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{feature.label}</p>
                        <p className="text-[11px] text-muted-foreground">{feature.category}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <InfoBox text="Dotările exacte nu sunt încă structurate în anunț. Solicită agentului lista completă înainte de programare." />
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                Facilitățile de mai sus sunt extrase din descrierea publicată și se reconfirmă la vizionare.
              </p>
            </Section>

            <Section title="Caracteristici" icon={Building}>
              <DetailGroup title="Detalii declarate în anunț">
                <DetailRow label="An construcție" value={property.yearBuilt ? String(property.yearBuilt) : 'Nespecificat'} />
                <DetailRow label="Tip proprietate" value={typeLabel} />
                <DetailRow label="Tranzacție" value={transactionLabel} />
                <DetailRow label="Ultima actualizare" value={formatPropertyUpdatedAt(property.updatedAt)} />
              </DetailGroup>
            </Section>

            <Section title="Context de preț" icon={Scale}>
              <PriceContextBlock property={property} candidates={candidateProperties} />
            </Section>

            <Section title="Istoricul anunțului" icon={History}>
              <ListingHistoryTimeline property={property} />
            </Section>

            <Section title="Verificări și transparență" icon={ShieldCheck}>
              <TrustChecklist property={property} />
            </Section>

            <Section title="Cât te costă, de fapt" icon={Clock3}>
              <AffordabilityBlock property={property} />
            </Section>

            {transactionKind(property.transaction) === 'sale' ? (
              <Section title="Ofertă și cost total de achiziție" icon={Scale}>
                <OfferCostsCalculator property={property} candidates={candidateProperties} />
              </Section>
            ) : null}

            {transactionKind(property.transaction) === 'rent' ? (
              <Section title="Chirie sau cumpărare?" icon={Scale}>
                <RentVsBuyCalculator property={property} candidates={candidateProperties} />
              </Section>
            ) : null}

            <Section title={`Localizare în ${property.zone}`} icon={MapPin}>
              {property.lat !== null && property.lng !== null ? (
                <div className="overflow-hidden rounded-lg border border-border bg-muted">
                  <iframe
                    title={`Hartă orientativă pentru ${property.title}`}
                    src={getMapEmbedUrl(property.lat, property.lng)}
                    className="h-72 w-full border-0 sm:h-96"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              ) : (
                <div className="flex h-56 items-center justify-center rounded-lg border border-border bg-muted text-center">
                  <div>
                    <MapPin className="mx-auto h-7 w-7 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">Poziția exactă nu este publicată</p>
                    <p className="mt-1 text-xs text-muted-foreground">Agentul o confirmă înainte de vizionare.</p>
                  </div>
                </div>
              )}
              <div className="mt-5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Împrejurimi · OpenStreetMap
                </h3>
                <div className="mt-3">
                  <OsmNearby
                    endpoint={`/api/properties/${encodeURIComponent(property.slug)}/osm`}
                    basisLabel="față de poziția publicată a anunțului"
                  />
                </div>
              </div>
              <div className="mt-5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Timp de drum cu mașina
                </h3>
                <div className="mt-3">
                  <CommuteDetail property={property} destination={commuteDestination} destination2={commuteDestination2} />
                </div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Poziția publicată este orientativă. Adresa exactă și timpii de deplasare se verifică înainte de vizionare.
              </p>
            </Section>

            <Section title="Documente necesare tranzacției" icon={FileText}>
              <DocumentsReadiness
                property={property}
                isAuthenticated={Boolean(user)}
                onRequestDocuments={() => openContact('documents')}
              />
            </Section>

            <Separator />
            <PropertyShareButtons property={property} />
          </div>

          <aside className="hidden lg:block">
            <Card className="sticky top-24 overflow-hidden rounded-lg border-border shadow-none">
              <CardContent className="space-y-5 p-5">
                <div className="flex items-center gap-3">
                  <Avatar className="h-12 w-12 border">
                    <AvatarFallback className="bg-accent font-semibold text-primary">HQS</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {!property.isDemo && property.responsibleName
                        ? property.responsibleName
                        : 'Echipa HQS Imobiliare'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {property.isDemo
                        ? 'Anunț demonstrativ — fără agent responsabil'
                        : property.responsibleName
                          ? `${property.responsibleRole === 'OWNER' ? 'Proprietar' : property.responsibleRole === 'AGENT' ? 'Agent responsabil' : 'Persoană responsabilă'} · ${property.trustVerificationStatus === 'VERIFIED' && property.verifiedAt ? 'date verificate administrativ' : 'date declarate în anunț'}`
                          : 'Agentul responsabil nu este publicat în anunț'}
                    </p>
                  </div>
                </div>
                {!property.isDemo && property.agentId ? (
                  <AgentProfileLink agentId={property.agentId} />
                ) : null}
                {!property.isDemo ? (() => {
                  const freshness = assessFreshness(property)
                  return (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      <span className="font-medium text-foreground">{freshness.label}.</span>{' '}
                      {freshness.detail}
                    </p>
                  )
                })() : null}
                <div className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                  <Clock3 className="h-4 w-4 shrink-0 text-primary" />
                  Răspuns în timpul programului agenției
                </div>
                <div className="space-y-2">
                  {canRequestViewing ? <Button className="h-11 w-full gap-2" onClick={handleSchedule}>
                    <CalendarCheck className="h-4 w-4" /> Programează vizionare
                  </Button> : (
                    <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground" role="status">
                      {ctaState.kind === 'demo' || ctaState.kind === 'staff' ? ctaState.explanation : ''}
                    </p>
                  )}
                  {canContact && <Button variant="outline" className="h-11 w-full gap-2" onClick={() => openContact()}>
                    <MessageSquare className="h-4 w-4" /> Contactează agentul
                  </Button>}
                  {!property.isDemo && property.agentId ? (
                    <ContactRevealButton agentId={property.agentId} propertyId={property.id} />
                  ) : null}
                  {!property.isDemo ? <ReportListingButton propertyId={property.id} /> : null}
                  <a
                    href="mailto:contact@hqsimobiliare.ro"
                    className="flex h-10 items-center justify-center gap-2 rounded-md text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <Mail className="h-4 w-4" /> contact@hqsimobiliare.ro
                  </a>
                </div>
                <Separator />
                <div className="grid grid-cols-2 gap-2">
                  <Button variant={isFav ? 'default' : 'outline'} onClick={handleToggleFavorite} className="gap-2">
                    <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                    {isFav ? 'Salvat' : 'Salvează'}
                  </Button>
                  <Button variant={isCompare ? 'default' : 'outline'} onClick={() => toggleCompare(property.id)} className="gap-2">
                    <Scale className="h-4 w-4" /> {isCompare ? 'Adăugat' : 'Compară'}
                  </Button>
                </div>
                <Separator />
                <div className="space-y-2 text-sm">
                  <DetailRow label="ID anunț" value={property.id.slice(0, 8).toUpperCase()} />
                  <DetailRow label="Zonă" value={property.zone} />
                  {property.sector ? <DetailRow label="Sector" value={property.sector} /> : null}
                </div>
                <div className="rounded-lg border border-border bg-muted p-3 text-xs leading-relaxed text-muted-foreground">
                  <div className="mb-1 flex items-center gap-1.5 font-medium text-primary">
                    <ShieldCheck className="h-4 w-4" /> Proces transparent
                  </div>
                  Programarea, documentele și semnăturile sunt urmărite în contul tău HQS.
                </div>
              </CardContent>
            </Card>
          </aside>
        </div>

        {relatedListings.length > 0 ? (
          <section className="mt-14 border-t pt-10" aria-labelledby="similar-properties-title">
            <div className="mb-6 flex items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Alternative relevante</p>
                <h2 id="similar-properties-title" className="mt-2 font-display text-2xl font-medium tracking-tight">Proprietăți similare</h2>
              </div>
              <Button variant="ghost" className="hidden sm:inline-flex" onClick={() => standalone ? window.location.assign('/proprietati') : navigateTo('proprietati')}>
                Vezi toate
              </Button>
            </div>
            <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
              Ordonate după un scor de asemănare din 12 puncte: aceeași zonă (5), același tip de
              tranzacție (3), același tip de proprietate (2), preț apropiat (până la 2). La scor
              egal, anunțul mai nou apare primul. Evidențierea sau plata nu influențează ordinea.
            </p>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {relatedListings.map(({ property: item, breakdown }) => (
                <div key={item.id}>
                  <PropertyCard property={item} />
                  <p className="mt-1 px-1 text-xs text-muted-foreground">
                    Scor de asemănare {breakdown.score}/{breakdown.maxScore}:{' '}
                    {breakdown.factors.filter((factor) => factor.points > 0).map((factor) => `${factor.label} (+${factor.points})`).join(' · ') || 'niciun criteriu comun'}
                    {item.isDemo ? ' · Anunț Demo' : ''}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* Sticky mobile actions (Phase 49): own the bottom edge below lg,
          so the bottom nav hides on this page. Safe-area padded. */}
      <div role="region" aria-label="Acțiuni proprietate" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-2">
          <div className="mr-auto hidden min-w-0 sm:block">
            <p className="truncate text-base font-semibold tabular-nums">
              {formatPrice(property.price)}
              {property.transaction === 'RENT' && <span className="text-xs font-normal text-muted-foreground"> / lună</span>}
            </p>
            <p className="truncate text-xs text-muted-foreground">{formatBucharestLocation(property.zone, property.sector)}</p>
          </div>
          <Button variant={isFav ? 'default' : 'outline'} size="icon" className="h-11 w-11 shrink-0" onClick={handleToggleFavorite} aria-pressed={isFav} aria-label={isFav ? 'Șterge de la favorite' : 'Adaugă la favorite'}>
            <Heart className={`h-5 w-5 ${isFav ? 'fill-current' : ''}`} />
          </Button>
          {canRequestViewing ? <Button className="h-11 min-w-0 flex-1 gap-2 sm:flex-none sm:px-6" onClick={handleSchedule}>
            <CalendarCheck className="h-4 w-4 shrink-0" /> <span className="truncate">Programează vizionare</span>
          </Button> : (
            <p className="min-w-0 flex-1 text-xs leading-snug text-muted-foreground" role="status">
              {ctaState.kind === 'demo' ? 'Anunț demonstrativ — fără vizionare sau contact.' : 'Cont de agent/admin — fără programare ca client.'}
            </p>
          )}
          {canContact && <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" onClick={() => openContact()} aria-label="Trimite mesaj agentului">
            <MessageSquare className="h-5 w-5" />
          </Button>}
        </div>
      </div>

      {contactMounted ? (
      <ContactFormDialog
        open={contactOpen}
        onOpenChange={setContactOpen}
        propertyTitle={property.title}
        propertyId={property.id}
        initialName={profile?.fullName || user?.user_metadata?.full_name || ''}
        initialEmail={user?.email || ''}
        initialPhone={profile?.phone || ''}
        initialMessage={contactMessage}
      />
      ) : null}
      <Dialog open={virtualTourOpen} onOpenChange={setVirtualTourOpen}>
        <DialogContent className="h-[min(92vh,900px)] max-w-[min(96vw,1440px)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden p-0">
          <DialogHeader className="border-b px-5 py-4 pr-14">
            <DialogTitle className="flex items-center gap-2">
              <Rotate3D className="h-5 w-5 text-primary" /> {property.virtualTour?.title || 'Tur virtual'}
            </DialogTitle>
            <DialogDescription>
              {property.virtualTour?.isDemo
                ? 'Demonstrație cu 4 camere sintetice conectate; deplasează-te prin uși sau folosește selectorul de camere.'
                : 'Navighează prin proprietate și folosește modul ecran complet pentru o experiență imersivă.'}
            </DialogDescription>
          </DialogHeader>
          {virtualTourOpen && property.virtualTour ? (
            <VirtualTourViewer tour={property.virtualTour} className="h-full min-h-0" title={`Tur virtual pentru ${property.title}`} />
          ) : null}
        </DialogContent>
      </Dialog>
      <AuthRequiredDialog
        open={authDialogOpen}
        onOpenChange={setAuthDialogOpen}
        actionLabel="Programează o vizionare"
        actionIcon={CalendarCheck}
        description="Pentru a programa o vizionare și a primi documentele aferente, trebuie să fii autentificat(ă)."
        returnPage="programare-vizionare"
        returnContext={{
          vizionarePropertyId: property.id,
          vizionarePropertyTitle: property.title,
          fromProperty: property.slug,
        }}
      />
    </div>
  )
}

function PropertyGallery({
  property,
  onLightbox,
  onBack,
}: {
  property: Property
  onLightbox: (images: string[], index: number) => void
  onBack: () => void
}) {
  const [currentImage, setCurrentImage] = useState(0)
  const [userLoaded, setUserLoaded] = useState(false)
  const swipeStartRef = useRef<SwipePoint | null>(null)
  const reducedData = useReducedData()
  const images = getPropertyImages(property)
  const gallery = parseGalleryUrls(property.galleryUrls)
  const blurFor = (image: string | undefined) =>
    blurForImageUrl(gallery, property.galleryBlurUrls, image)
  // Reduced-data (Phase 49, extends Phase 28): until the preference is
  // read we render the placeholder frame, so a Save-Data browser never
  // requests the hero photo first and learns the preference second.
  // In reduced-data mode photos load only after an explicit tap;
  // navigating afterwards is itself an explicit request per photo.
  const reducedEnabled = reducedData.ready && reducedData.enabled
  const mediaMode = !reducedData.ready && !userLoaded
    ? 'placeholder'
    : galleryMediaMode({ reducedDataEnabled: reducedEnabled, userLoaded })
  const thumbnailImages = shouldRenderGalleryThumbnailImages({
    reducedDataEnabled: reducedEnabled || !reducedData.ready,
    userLoaded,
  })
  const nextImage = () => { setUserLoaded(true); setCurrentImage((index) => stepGalleryIndex(index, images.length, 'next')) }
  const previousImage = () => { setUserLoaded(true); setCurrentImage((index) => stepGalleryIndex(index, images.length, 'prev')) }
  const selectImage = (index: number) => {
    setUserLoaded(true)
    setCurrentImage(index)
  }

  // Discrete horizontal swipe (release past a threshold; no
  // drag-follow). touch-pan-y keeps vertical page scroll native, and
  // resolveSwipe ignores mostly-vertical movement.
  const handlePointerDown = (event: React.PointerEvent) => {
    if (images.length < 2 || mediaMode !== 'image') return
    if ((event.target as HTMLElement).closest('button')) return
    swipeStartRef.current = { x: event.clientX, y: event.clientY }
  }
  const handlePointerUp = (event: React.PointerEvent) => {
    const start = swipeStartRef.current
    swipeStartRef.current = null
    if (!start) return
    const direction = resolveSwipe({ start, end: { x: event.clientX, y: event.clientY } })
    if (direction === 'next') nextImage()
    else if (direction === 'prev') previousImage()
  }

  return (
    <section
      className="relative bg-muted"
      aria-label="Galerie foto proprietate"
      onKeyDown={(event) => {
        if (images.length < 2) return
        if (event.key === 'ArrowRight') { event.preventDefault(); nextImage() }
        else if (event.key === 'ArrowLeft') { event.preventDefault(); previousImage() }
      }}
    >
      <div
        className="relative aspect-[4/3] touch-pan-y overflow-hidden sm:aspect-[16/8] lg:aspect-[21/7]"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => { swipeStartRef.current = null }}
      >
        {mediaMode === 'image' ? (
          <FallbackImage
            loading="eager"
            fetchPriority="high"
            decoding="async"
            draggable={false}
            key={currentImage}
            blurSrc={blurFor(images[currentImage])}
            variant="hero"
            src={images[currentImage]}
            alt={`${property.title} — fotografia ${currentImage + 1} din ${images.length}`}
            className="animate-fade-in h-full w-full select-none object-cover"
          />
        ) : reducedData.ready ? (
          <button
            type="button"
            onClick={() => setUserLoaded(true)}
            className="flex h-full w-full flex-col items-center justify-center gap-2 bg-muted px-6 text-center text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            aria-label={`Încarcă fotografiile proprietății (${images.length}) — mod date reduse activ`}
          >
            <ImageOff className="h-6 w-6" aria-hidden="true" />
            <span>Fotografii neîncărcate — mod date reduse</span>
            <span className="font-medium text-foreground underline underline-offset-4">Încarcă fotografiile</span>
          </button>
        ) : (
          <div role="status" className="flex h-full w-full items-center justify-center bg-muted text-sm text-muted-foreground">
            Se încarcă galeria…
          </div>
        )}

        <button type="button" onClick={onBack} className="absolute left-4 top-4 z-10 flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-accent">
          <ArrowLeft className="h-4 w-4" /> Înapoi
        </button>

        <div aria-hidden="true" className="absolute right-4 top-4 z-10 rounded-md bg-foreground px-3 py-1.5 text-xs font-medium tabular-nums text-background">
          {currentImage + 1} / {images.length}
        </div>
        <p aria-live="polite" className="sr-only">
          Fotografia {currentImage + 1} din {images.length}
          {images.length > 1 ? '. Folosește butoanele de navigare, tastele săgeată sau glisează orizontal.' : ''}
        </p>

        {images.length > 1 ? (
          <>
            <Button type="button" variant="secondary" size="icon" className="absolute left-3 top-1/2 h-11 w-11 -translate-y-1/2 rounded-md border border-border bg-card text-foreground shadow-sm hover:bg-accent" onClick={previousImage} aria-label="Fotografia precedentă">
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <Button type="button" variant="secondary" size="icon" className="absolute right-3 top-1/2 h-11 w-11 -translate-y-1/2 rounded-md border border-border bg-card text-foreground shadow-sm hover:bg-accent" onClick={nextImage} aria-label="Fotografia următoare">
              <ChevronRight className="h-5 w-5" />
            </Button>
          </>
        ) : null}

        <button type="button" onClick={() => onLightbox(images, currentImage)} className="absolute bottom-4 right-4 z-10 flex min-h-11 items-center justify-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-accent" aria-label={`Deschide galeria cu ${images.length} fotografii`}>
          <Maximize2 className="h-4 w-4" />
          <span className="hidden sm:inline">Vezi toate fotografiile</span>
        </button>
      </div>

      {images.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto border-b bg-background px-4 py-3">
          {images.map((image, index) => (
            <button key={`${image}-${index}`} type="button" onClick={() => selectImage(index)} aria-label={`Afișează fotografia ${index + 1}`} aria-current={index === currentImage ? 'true' : undefined} className={`flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md border-2 text-sm font-medium tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${index === currentImage ? 'border-primary text-primary ring-2 ring-primary/20' : 'border-transparent text-muted-foreground opacity-65 hover:opacity-100'}`}>
              {thumbnailImages ? (
                <FallbackImage loading="lazy" decoding="async" variant="thumb" blurSrc={blurFor(image)} src={image} alt="" className="h-full w-full object-cover" />
              ) : (
                <span aria-hidden="true">{index + 1}</span>
              )}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  )
}

function Section({ title, icon: Icon, children }: { title: string; icon?: React.ElementType; children: React.ReactNode }) {
  return (
    <section className="border-t pt-8">
      <h2 className="mb-4 flex items-center gap-2 font-display text-xl font-medium tracking-tight">
        {Icon ? <Icon className="h-5 w-5 text-primary" /> : null}
        {title}
      </h2>
      {children}
    </section>
  )
}

function MetricCard({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-none sm:p-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-accent">
        <Icon className="h-5 w-5 text-primary" />
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold tabular-nums">{value}</div>
        <div className="truncate text-xs text-muted-foreground">{label}</div>
      </div>
    </div>
  )
}

function DetailGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4 shadow-none">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      <div className="space-y-3">{children}</div>
    </div>
  )
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-right font-medium tabular-nums">{value}</span>
    </div>
  )
}

function InfoBox({ text }: { text: string }) {
  return (
    <div className="mt-4 flex items-start gap-3 rounded-lg border border-border bg-muted p-4 text-sm leading-relaxed text-muted-foreground">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <p>{text}</p>
    </div>
  )
}



function PropertyUnavailable({ standalone }: { standalone: boolean }) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="max-w-md text-center">
        <SearchX className="mx-auto h-10 w-10 text-muted-foreground" />
        <h1 className="mt-4 font-display text-2xl font-medium">Proprietatea nu este disponibilă</h1>
        <p className="mt-2 text-sm text-muted-foreground">Anunțul nu există, a fost retras sau nu mai este publicat.</p>
        <Button className="mt-6" onClick={() => standalone ? window.location.assign('/proprietati') : useAppStore.getState().navigateTo('proprietati')}>
          Vezi proprietățile active
        </Button>
      </div>
    </div>
  )
}

function PropertyPageSkeleton() {
  return (
    <div className="min-h-[calc(100vh-4rem)]">
      <Skeleton className="aspect-[4/3] w-full sm:aspect-[16/8] lg:aspect-[21/7]" />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-8">
            <Skeleton className="h-9 w-3/4" />
            <Skeleton className="h-12 w-56" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-20 w-full" />)}
            </div>
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
          <Skeleton className="hidden h-[520px] w-full lg:block" />
        </div>
      </div>
    </div>
  )
}
