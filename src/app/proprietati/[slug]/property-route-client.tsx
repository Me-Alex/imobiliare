'use client'

import { useEffect, useMemo, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { SiteHeader } from '@/components/layout/site-header'
import { SiteFooter } from '@/components/layout/site-footer'
import { CookieConsent } from '@/components/layout/cookie-consent'
import { BackToTop } from '@/components/layout/back-to-top'
import { GalleryLightbox } from '@/components/dialogs/gallery-lightbox'
import { PropertyCompare } from '@/components/property/property-compare'
import { FavoritesPanel } from '@/components/panels/favorites-panel'
import { PriceAlertsPanel } from '@/components/panels/price-alerts-panel'
import { SavedSearchesPanel } from '@/components/panels/saved-searches-panel'
import { NotificationsPanel } from '@/components/panels/notifications-panel'
import { AIChatWidget } from '@/components/features/ai-chat-widget'
import { AuthProvider } from '@/contexts/auth-context'
import { useCoinsHydration } from '@/hooks/use-coin-actions'
import { useAppStore } from '@/store/use-app-store'
import { PropertyPage } from '@/views/property-page'
import type { Property } from '@/lib/types'
import { getPageDestination } from '@/lib/route-config'
import { rememberRecentlyViewedProperty } from '@/lib/recently-viewed'
import { getPropertyAiPrompts } from '@/lib/property-insights'

interface PropertyRouteClientProps {
  property: Property
}

function PropertyRouteContent({ property }: PropertyRouteClientProps) {
  useCoinsHydration()
  const [navigationReady, setNavigationReady] = useState(false)
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [savedSearchesOpen, setSavedSearchesOpen] = useState(false)
  const {
    currentPage,
    lightboxImages,
    lightboxIndex,
    lightboxVirtualTour,
    lightboxMode,
    lightboxSceneId,
    lightboxTitle,
    clearLightbox,
    chatOpen,
    setChatOpen,
    priceAlertsOpen,
    setPriceAlertsOpen,
  } = useAppStore()

  const aiPrompts = useMemo(() => getPropertyAiPrompts(property), [property])

  useEffect(() => {
    useAppStore.setState({ currentPage: 'proprietate', selectedPropertySlug: property.slug })
    rememberRecentlyViewedProperty(property.slug)
    const readyTimer = window.setTimeout(() => setNavigationReady(true), 0)
    return () => window.clearTimeout(readyTimer)
  }, [property.slug])

  useEffect(() => {
    if (!navigationReady) return
    if (currentPage !== 'proprietate') {
      window.location.assign(getPageDestination(currentPage))
    }
  }, [currentPage, navigationReady])

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a href="#main-content" className="skip-link">Treci la conținutul principal</a>
      <SiteHeader
        onOpenFavorites={() => setFavoritesOpen(true)}
        onOpenPriceAlerts={() => setPriceAlertsOpen(true)}
        onOpenNotifications={() => setNotificationsOpen(true)}
        onOpenSavedSearches={() => setSavedSearchesOpen(true)}
      />
      <main id="main-content" tabIndex={-1}>
        <PropertyPage
          initialSlug={property.slug}
          initialProperty={property}
          standalone
          onOpenPriceAlerts={() => setPriceAlertsOpen(true)}
        />
      </main>
      <SiteFooter />
      <FavoritesPanel open={favoritesOpen} onOpenChange={setFavoritesOpen} />
      <PriceAlertsPanel open={priceAlertsOpen} onOpenChange={setPriceAlertsOpen} />
      <NotificationsPanel open={notificationsOpen} onOpenChange={setNotificationsOpen} />
      <SavedSearchesPanel open={savedSearchesOpen} onOpenChange={setSavedSearchesOpen} />
      <PropertyCompare />
      <GalleryLightbox
        key={`${lightboxImages.join(',')}:${lightboxVirtualTour?.id || ''}:${lightboxMode}`}
        images={lightboxImages}
        initialIndex={lightboxIndex}
        open={lightboxImages.length > 0 || Boolean(lightboxVirtualTour)}
        onClose={clearLightbox}
        virtualTour={lightboxVirtualTour}
        initialMode={lightboxMode}
        initialSceneId={lightboxSceneId}
        title={lightboxTitle}
      />
      <CookieConsent />
      <Toaster richColors position="bottom-right" />
      <AIChatWidget
        open={chatOpen}
        onOpenChange={setChatOpen}
        elevatedOnMobile
        contextSuggestions={aiPrompts}
      />
      <BackToTop />
    </div>
  )
}

export function PropertyRouteClient({ property }: PropertyRouteClientProps) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: { retry: 1, refetchOnWindowFocus: false },
    },
  }))

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PropertyRouteContent property={property} />
      </AuthProvider>
    </QueryClientProvider>
  )
}
