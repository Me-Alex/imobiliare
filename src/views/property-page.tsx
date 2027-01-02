'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  BadgeDollarSign,
  BarChart3,
  Bath,
  BedDouble,
  Bell,
  Building,
  Calculator,
  Calendar,
  CalendarCheck,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Clock3,
  Compass,
  FileText,
  FolderCheck,
  Info,
  Mail,
  MapPin,
  Maximize2,
  MessageSquare,
  SearchX,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react'
import { PageContainer, PageShell } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardContent } from '@/components/ui/card'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { useAppStore } from '@/store/use-app-store'
import { useAuth } from '@/contexts/auth-context'
import { useCoinActions } from '@/hooks/use-coin-actions'
import { useProperties, useProperty } from '@/hooks/use-properties'
import { PropertyBentoGallery } from '@/components/property/property-bento-gallery'
import { PropertyMarketPosition } from '@/components/property/property-market-position'
import { PropertyCostSimulator } from '@/components/property/property-cost-simulator'
import { PropertyLocationMap } from '@/components/property/property-location-map'
import { PropertyTransactionJourney } from '@/components/property/property-transaction-journey'
import { PropertyCard } from '@/components/property/property-card'
import { RecentlyViewed } from '@/components/panels/recently-viewed'
import { ContactFormDialog } from '@/components/dialogs/contact-form-dialog'
import { AuthRequiredDialog } from '@/components/dialogs/auth-required-dialog'
import { formatBucharestLocation, formatPrice } from '@/lib/utils'
import {
  formatPropertyUpdatedAt,
  getPropertyFeatures,
  getRelatedProperties,
} from '@/lib/property-details'
import {
  formatListingPricePerSqm,
  getAdaptivePropertyMetrics,
  getPropertyAiPrompts,
  isRentalProperty,
} from '@/lib/property-insights'
import { getRecentlyViewedSlugs } from '@/lib/recently-viewed'
import type { Property } from '@/lib/types'
import type { LightboxMediaMode } from '@/store/slices/ui'
import { recordPropertyView } from '@/lib/transaction-workspace'
import { toast } from 'sonner'

interface PropertyPageProps {
  initialSlug?: string
  initialProperty?: Property
  standalone?: boolean
  onOpenPriceAlerts?: () => void
}

type ContactIntent = 'general' | 'documents'
type PropertyDetailTab = 'overview' | 'location' | 'dossier'
type PropertyFinanceTab = 'market' | 'simulator'
type PropertyDiscoveryTab = 'similar' | 'recent'

const METRIC_ICONS: Record<string, React.ElementType> = {
  rooms: BedDouble,
  area: Maximize2,
  bathrooms: Bath,
  floor: Building,
  sqmPrice: BadgeDollarSign,
  regime: Compass,
  location: MapPin,
  yearBuilt: Calendar,
}

export function PropertyPage({
  initialSlug,
  initialProperty,
  standalone = false,
  onOpenPriceAlerts,
}: PropertyPageProps = {}) {
  const {
    selectedPropertySlug,
    favorites,
    compareList,
    toggleFavorite,
    toggleCompare,
    setVizionareProperty,
    setSelectedZone,
    navigateTo,
    setSelectedPropertySlug,
    setLightbox,
    openChatWithPrompt,
    setPriceAlertsOpen,
  } = useAppStore()
  const { user, profile } = useAuth()
  const { onFavorite, onUnfavorite } = useCoinActions()

  const [authDialogOpen, setAuthDialogOpen] = useState(false)
  const [contactOpen, setContactOpen] = useState(false)
  const [contactIntent, setContactIntent] = useState<ContactIntent>('general')
  const [galleryMediaMode, setGalleryMediaMode] = useState<LightboxMediaMode>('photos')
  const [detailTab, setDetailTab] = useState<PropertyDetailTab>('overview')
  const [financeTab, setFinanceTab] = useState<PropertyFinanceTab>('market')
  const [discoveryTab, setDiscoveryTab] = useState<PropertyDiscoveryTab>('similar')
  const [descriptionExpanded, setDescriptionExpanded] = useState(false)
  const [hasRecentHistory, setHasRecentHistory] = useState(false)

  const slug = initialSlug || selectedPropertySlug
  const { data: property, isLoading, isError } = useProperty(slug, initialProperty)
  const { data: candidateProperties = [] } = useProperties({}, { allPages: true })
  const propertyId = property?.id

  useEffect(() => {
    if (propertyId) void recordPropertyView(propertyId)
  }, [propertyId])

  useEffect(() => {
    setHasRecentHistory(getRecentlyViewedSlugs().length > 0)
  }, [slug])

  const relatedProperties = useMemo(
    () => (property ? getRelatedProperties(property, candidateProperties, 3) : []),
    [candidateProperties, property],
  )

  if (isLoading) return <PropertyPageSkeleton />
  if (isError || !property) return <PropertyUnavailable standalone={standalone} />

  const isFav = favorites.includes(property.id)
  const isCompare = compareList.includes(property.id)
  const rental = isRentalProperty(property)
  const canRequestViewing = !user || profile?.role === 'CLIENT' || profile?.role === 'OWNER'
  const features = getPropertyFeatures(property)
  const heroMetrics = getAdaptivePropertyMetrics(property)
  const formattedSqm = formatListingPricePerSqm(property)
  const aiPrompts = getPropertyAiPrompts(property)
  const longDescription = property.description.length > 420
  const effectiveDiscoveryTab: PropertyDiscoveryTab =
    relatedProperties.length === 0 && hasRecentHistory ? 'recent' : discoveryTab

  const navigateRouteOrStore = (targetPage: 'acasa' | 'proprietati' | 'analiza' | 'evaluare', path: string) => {
    setSelectedPropertySlug(null)
    if (standalone) {
      window.location.assign(path)
      return
    }
    navigateTo(targetPage)
  }

  const handleBack = () => {
    navigateRouteOrStore('proprietati', '/proprietati')
  }

  const handleNavigateZone = () => {
    setSelectedZone(property.zone)
    navigateRouteOrStore('proprietati', '/proprietati')
  }

  const handleToggleFavorite = () => {
    const wasFavorite = favorites.includes(property.id)
    toggleFavorite(property.id)
    if (!wasFavorite) void onFavorite(property.id)
    else void onUnfavorite(property.id)
  }

  const handleSchedule = () => {
    if (!user) {
      setAuthDialogOpen(true)
      return
    }
    if (profile && !['CLIENT', 'OWNER'].includes(profile.role)) {
      toast.info('Programările noi sunt dedicate conturilor de client și proprietar.', {
        description: 'Poți gestiona vizionările active din spațiul contului tău.',
      })
      navigateTo('vizionarile-mele')
      return
    }

    setVizionareProperty(property.id, property.title)
    try {
      sessionStorage.setItem(
        'pm-route-viewing-context',
        JSON.stringify({
          propertyId: property.id,
          propertyTitle: property.title,
          propertySlug: property.slug,
        }),
      )
    } catch {
      // Ignore storage quota errors
    }
    navigateTo('programare-vizionare')
  }

  const openContact = (intent: ContactIntent = 'general') => {
    setContactIntent(intent)
    setContactOpen(true)
  }

  const focusLocationTab = () => {
    setDetailTab('location')
    document.getElementById('hub-detalii-proprietate')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const handleOpenPriceAlert = () => {
    if (onOpenPriceAlerts) {
      onOpenPriceAlerts()
      return
    }
    setPriceAlertsOpen(true)
  }

  const contactMessage =
    contactIntent === 'documents'
      ? `Bună ziua, doresc releveul / planul proprietății și informații despre documentele disponibile pentru „${property.title}” (${property.zone}).`
      : `Bună ziua, sunt interesat(ă) de proprietatea „${property.title}” din ${property.zone} și doresc mai multe detalii.`

  return (
    <PageShell className="pb-24 lg:pb-12">
      {/* Unified Media Hub: Editorial Bento Gallery + Inline 360° Tour + Quick Actions */}
      <PropertyBentoGallery
        key={property.id}
        property={property}
        isFavorite={isFav}
        isCompared={isCompare}
        activeMedia={galleryMediaMode}
        onMediaChange={setGalleryMediaMode}
        onBack={handleBack}
        onNavigateHome={() => navigateRouteOrStore('acasa', '/')}
        onNavigateZone={handleNavigateZone}
        onToggleFavorite={handleToggleFavorite}
        onToggleCompare={() => toggleCompare(property.id)}
        onOpenLightbox={(images, index, options) => setLightbox(images, index, options)}
      />

      <PageContainer className="py-6 sm:py-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
          {/* Primary Consolidated Workspace Column */}
          <div className="min-w-0 space-y-6">
            {/* Compact Listing Header & Adaptive Key Metrics (zero duplicated badges or desktop price) */}
            <header className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {property.featured ? (
                  <Badge className="border-0 bg-emerald-800 text-white">Popular</Badge>
                ) : null}
                <Badge
                  variant="outline"
                  className="gap-1 border-emerald-500/35 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                >
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Anunț activ verificat
                </Badge>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                    {property.title}
                  </h1>
                  <button
                    type="button"
                    onClick={focusLocationTab}
                    className="inline-flex items-center gap-1.5 text-left text-sm text-muted-foreground transition-colors hover:text-primary"
                  >
                    <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>
                      {property.address}, {formatBucharestLocation(property.zone, property.sector)}
                    </span>
                  </button>
                </div>

                {/* Shown on mobile/tablet only; on desktop (lg+) price is shown once in the adjacent sticky card */}
                <div className="shrink-0 rounded-2xl border bg-card px-4 py-2.5 shadow-xs sm:text-right lg:hidden">
                  <div className="flex items-baseline gap-1.5 sm:justify-end">
                    <span className="text-2xl font-bold tracking-tight tabular-nums text-primary sm:text-3xl">
                      {formatPrice(property.price, property.currency)}
                    </span>
                    {rental ? (
                      <span className="text-xs font-medium text-muted-foreground">/ lună</span>
                    ) : null}
                  </div>
                  {formattedSqm ? (
                    <p className="mt-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                      {formattedSqm}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Adaptive Key Metrics Bar */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {heroMetrics.map((metric) => {
                  const Icon = METRIC_ICONS[metric.key] || Building
                  return (
                    <div
                      key={metric.key}
                      className="flex min-w-0 items-center gap-2.5 rounded-xl border bg-card p-3 shadow-2xs"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-foreground">{metric.value}</div>
                        <div className="truncate text-xs text-muted-foreground">{metric.label}</div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </header>

            {/* HUB 1: Property Overview, Interactive Map & Digital Transaction Dossier */}
            <section
              id="hub-detalii-proprietate"
              aria-label="Detalii proprietate, localizare și documente"
              className="scroll-mt-24 overflow-hidden rounded-2xl border bg-card shadow-xs"
            >
              {/* Inline Segmented Tab Bar (same pattern as Gallery Foto / Tur 360°) */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/25 px-4 py-3 sm:px-5">
                <div
                  role="tablist"
                  aria-label="Informații proprietate"
                  className="flex max-w-full gap-1 overflow-x-auto rounded-full border bg-background p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'overview'}
                    onClick={() => setDetailTab('overview')}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      detailTab === 'overview'
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Descriere & dotări</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'location'}
                    onClick={() => setDetailTab('location')}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      detailTab === 'location'
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hartă & proximitate</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'dossier'}
                    onClick={() => setDetailTab('dossier')}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      detailTab === 'dossier'
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <FolderCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Dosar & tranzacție</span>
                  </button>
                </div>

                <span className="hidden text-xs font-medium text-muted-foreground xl:inline">
                  Cod HQS-{property.id.slice(0, 6).toUpperCase()}
                </span>
              </div>

              <div className="p-4 sm:p-6">
                {detailTab === 'overview' ? (
                  <div className="space-y-5">
                    <div>
                      <p
                        className={`whitespace-pre-line text-sm leading-relaxed text-foreground/90 sm:text-[15px] ${
                          longDescription && !descriptionExpanded ? 'line-clamp-4' : ''
                        }`}
                      >
                        {property.description}
                      </p>
                      {longDescription ? (
                        <button
                          type="button"
                          onClick={() => setDescriptionExpanded((prev) => !prev)}
                          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          {descriptionExpanded ? (
                            <>
                              <span>Restrânge descrierea</span>
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            </>
                          ) : (
                            <>
                              <span>Citește toată descrierea</span>
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            </>
                          )}
                        </button>
                      ) : null}
                    </div>

                    {/* Non-redundant complementary metadata strip (facts not already shown in hero metrics) */}
                    <div className="grid gap-2.5 border-t pt-4 sm:grid-cols-3">
                      <div className="rounded-xl border bg-muted/15 px-3.5 py-2.5">
                        <p className="text-[11px] text-muted-foreground">An construcție</p>
                        <p className="mt-0.5 text-xs font-semibold text-foreground sm:text-sm">
                          {property.yearBuilt ? String(property.yearBuilt) : 'Se confirmă din acte'}
                        </p>
                      </div>
                      <div className="rounded-xl border bg-muted/15 px-3.5 py-2.5">
                        <p className="text-[11px] text-muted-foreground">Actualizat</p>
                        <p className="mt-0.5 text-xs font-semibold text-foreground sm:text-sm">
                          {formatPropertyUpdatedAt(property.updatedAt)}
                        </p>
                      </div>
                      <div className="rounded-xl border bg-muted/15 px-3.5 py-2.5">
                        <p className="text-[11px] text-muted-foreground">Regim vizionare</p>
                        <p className="mt-0.5 text-xs font-semibold text-foreground sm:text-sm">
                          Programare online & fișă digitală
                        </p>
                      </div>
                    </div>

                    {/* Compact Inline Amenities Pills */}
                    <div className="border-t pt-4">
                      <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        <Wrench className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        <span>Dotări și facilități identificate</span>
                      </div>
                      {features.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {features.map((feature) => (
                            <span
                              key={feature.label}
                              className="inline-flex items-center gap-1.5 rounded-full border bg-muted/20 px-3 py-1.5 text-xs font-medium text-foreground"
                            >
                              {feature.category === 'Acces' ? (
                                <Car className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                              )}
                              <span>{feature.label}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Lista completă a dotărilor tehnice se confirmă împreună cu consultantul HQS la programarea vizionării.
                        </p>
                      )}
                    </div>
                  </div>
                ) : detailTab === 'location' ? (
                  <PropertyLocationMap property={property} embedded />
                ) : (
                  <div className="space-y-4">
                    <PropertyTransactionJourney
                      property={property}
                      canRequestViewing={canRequestViewing}
                      onScheduleViewing={handleSchedule}
                      onRequestDocuments={() => openContact('documents')}
                      embedded
                    />
                    <div className="flex items-start gap-2.5 rounded-xl border bg-muted/20 p-3.5 text-xs leading-relaxed text-muted-foreground">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <p>
                        Informațiile din anunț, suprafețele, disponibilitatea și estimările financiare au caracter informativ și se validează documentar prin extras de Carte Funciară, releveu cadastral și acte de proprietate înainte de angajarea juridică a părților.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* HUB 2: Market Intelligence & Financing / Move-In Cost Simulator */}
            <section
              id="hub-analiza-financiara"
              aria-label="Analiză piață și simulator costuri"
              className="scroll-mt-24 overflow-hidden rounded-2xl border bg-card shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/25 px-4 py-3 sm:px-5">
                <div
                  role="tablist"
                  aria-label="Analiză financiară și piață"
                  className="flex max-w-full gap-1 overflow-x-auto rounded-full border bg-background p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={financeTab === 'market'}
                    onClick={() => setFinanceTab('market')}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      financeTab === 'market'
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Piața din {property.zone}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={financeTab === 'simulator'}
                    onClick={() => setFinanceTab('simulator')}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      financeTab === 'simulator'
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{rental ? 'Simulator buget închiriere' : 'Simulator credit & taxe'}</span>
                  </button>
                </div>

                <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
                  {rental ? 'Estimare chirie & garanție' : 'Benchmark zonă & costuri notariale'}
                </span>
              </div>

              <div className="p-4 sm:p-6">
                {financeTab === 'market' ? (
                  <PropertyMarketPosition
                    property={property}
                    peerProperties={candidateProperties}
                    onOpenMarketAnalysis={() => navigateRouteOrStore('analiza', '/analiza-piata')}
                    onOpenValuation={() => navigateRouteOrStore('evaluare', '/evaluare')}
                    onAskAi={(prompt) => openChatWithPrompt(prompt)}
                    embedded
                  />
                ) : (
                  <PropertyCostSimulator
                    property={property}
                    onAskAi={(prompt) => openChatWithPrompt(prompt)}
                    embedded
                  />
                )}
              </div>
            </section>
          </div>

          {/* Unified Sticky Desktop Conversion + AI Advisor Card (Single Card) */}
          <aside className="hidden lg:block" aria-label="Programare vizionare și consultanță">
            <div className="sticky top-24">
              <Card className="overflow-hidden rounded-2xl shadow-sm">
                <CardContent className="space-y-4 p-5">
                  {/* Price Summary */}
                  <div className="border-b pb-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                        {formatPrice(property.price, property.currency)}
                        {rental ? (
                          <span className="ml-1 text-xs font-normal text-muted-foreground">/ lună</span>
                        ) : null}
                      </span>
                      {formattedSqm ? (
                        <span className="text-xs font-medium tabular-nums text-muted-foreground">
                          {formattedSqm}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {formatBucharestLocation(property.zone, property.sector)} · Cod HQS-{property.id.slice(0, 6).toUpperCase()}
                    </p>
                  </div>

                  {/* Agency Team Header */}
                  <div className="flex items-center gap-3">
                    <Avatar className="h-10 w-10 border">
                      <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                        HQS
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">Consultanță HQS Imobiliare</p>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock3 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                        Alocare automată agent la programare
                      </p>
                    </div>
                  </div>

                  {/* Primary Conversion CTAs */}
                  <div className="space-y-2">
                    {canRequestViewing ? (
                      <Button className="h-10 w-full gap-2 text-sm font-semibold" onClick={handleSchedule}>
                        <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                        Programează vizionare
                      </Button>
                    ) : null}

                    <Button
                      type="button"
                      variant="outline"
                      className="h-9.5 w-full gap-2 text-sm"
                      onClick={() => openContact('general')}
                    >
                      <MessageSquare className="h-4 w-4" aria-hidden="true" />
                      Trimite mesaj agentului
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      className="h-8.5 w-full gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                      onClick={handleOpenPriceAlert}
                    >
                      <Bell className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Alertă de preț în {property.zone}
                    </Button>
                  </div>

                  {/* Compact Deal Room Trust Strip */}
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs leading-snug text-muted-foreground">
                    <div className="mb-0.5 flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Trasabilitate în Deal Room
                    </div>
                    Fișa de vizionare, oferta și documentele semnate rămân în contul tău.
                  </div>

                  <Separator />

                  {/* Integrated Contextual AI Property Advisor */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        Consultant AI HQS
                      </span>
                      <a
                        href="mailto:contact@hqsimobiliare.ro"
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        <Mail className="h-3 w-3" aria-hidden="true" />
                        Email direct
                      </a>
                    </div>

                    <div className="space-y-1.5">
                      {aiPrompts.slice(0, 2).map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => openChatWithPrompt(prompt)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border bg-muted/20 px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-background hover:text-foreground"
                        >
                          <span className="line-clamp-2 leading-snug">{prompt}</span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </aside>
        </div>

        {/* HUB 3: Consolidated Discovery Section (Similar Properties + Recently Viewed in One Section) */}
        {(relatedProperties.length > 0 || hasRecentHistory) ? (
          <section className="mt-10 border-t pt-8" aria-label="Recomandări și istoric proprietăți">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {relatedProperties.length > 0 && hasRecentHistory ? (
                  <div
                    role="tablist"
                    aria-label="Selecție proprietăți"
                    className="inline-flex items-center gap-1 rounded-full border bg-card p-1 shadow-2xs"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveDiscoveryTab === 'similar'}
                      onClick={() => setDiscoveryTab('similar')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        effectiveDiscoveryTab === 'similar'
                          ? 'bg-primary text-primary-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Building className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Proprietăți similare ({relatedProperties.length})</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveDiscoveryTab === 'recent'}
                      onClick={() => setDiscoveryTab('recent')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        effectiveDiscoveryTab === 'recent'
                          ? 'bg-primary text-primary-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Recent vizualizate</span>
                    </button>
                  </div>
                ) : (
                  <h2 className="text-lg font-semibold tracking-tight">
                    {relatedProperties.length > 0
                      ? `Proprietăți similare în ${property.zone} și zone apropiate`
                      : 'Proprietăți vizualizate recent'}
                  </h2>
                )}
              </div>

              <Button variant="outline" size="sm" onClick={handleBack} className="gap-1.5 text-xs">
                Vezi toate proprietățile
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>

            {effectiveDiscoveryTab === 'similar' && relatedProperties.length > 0 ? (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {relatedProperties.map((item) => (
                  <PropertyCard key={item.id} property={item} />
                ))}
              </div>
            ) : (
              <RecentlyViewed embedded />
            )}
          </section>
        ) : null}
      </PageContainer>

      {/* Mobile Sticky Conversion Bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-3 py-2.5 shadow-[0_-8px_30px_rgba(0,0,0,0.1)] backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="truncate text-base font-bold tabular-nums text-foreground">
              {formatPrice(property.price, property.currency)}
              {rental ? <span className="ml-1 text-xs font-normal text-muted-foreground">/ lună</span> : null}
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              {property.zone} · {property.areaSqm} m²
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-10 w-10"
              onClick={() => openChatWithPrompt(aiPrompts[0]!)}
              aria-label="Întreabă consultantul AI despre această proprietate"
            >
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-10 w-10"
              onClick={() => openContact('general')}
              aria-label="Trimite mesaj agentului"
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
            </Button>
            {canRequestViewing ? (
              <Button className="h-10 gap-1.5 px-4 text-xs font-semibold sm:text-sm" onClick={handleSchedule}>
                <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                Vizionare
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Dialogs */}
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

      <AuthRequiredDialog
        open={authDialogOpen}
        onOpenChange={setAuthDialogOpen}
        actionLabel="Programează o vizionare"
        actionIcon={CalendarCheck}
        description="Pentru a programa o vizionare și a primi documentele aferente în Deal Room, trebuie să fii autentificat(ă)."
        returnPage="programare-vizionare"
        returnContext={{
          vizionarePropertyId: property.id,
          vizionarePropertyTitle: property.title,
          fromProperty: property.slug,
        }}
      />
    </PageShell>
  )
}

function PropertyUnavailable({ standalone }: { standalone: boolean }) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="max-w-md text-center">
        <SearchX className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Proprietatea nu este disponibilă</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Anunțul nu există, a fost retras sau nu mai este publicat în catalogul activ.
        </p>
        <Button
          className="mt-6"
          onClick={() =>
            standalone
              ? window.location.assign('/proprietati')
              : useAppStore.getState().navigateTo('proprietati')
          }
        >
          Vezi proprietățile active
        </Button>
      </div>
    </div>
  )
}

function PropertyPageSkeleton() {
  return (
    <PageShell>
      <div className="border-b bg-muted/20 py-5">
        <PageContainer>
          <Skeleton className="mb-4 h-8 w-56 rounded-full" />
          <div className="grid h-[340px] gap-3 lg:h-[440px] lg:grid-cols-12">
            <Skeleton className="h-full rounded-2xl lg:col-span-7" />
            <div className="hidden gap-3 lg:col-span-5 lg:grid lg:grid-rows-2">
              <Skeleton className="h-full rounded-2xl" />
              <Skeleton className="h-full rounded-2xl" />
            </div>
          </div>
        </PageContainer>
      </div>
      <PageContainer className="py-8">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            <Skeleton className="h-10 w-3/4" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-16 w-full rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-72 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
          <Skeleton className="hidden h-[460px] w-full rounded-2xl lg:block" />
        </div>
      </PageContainer>
    </PageShell>
  )
}
