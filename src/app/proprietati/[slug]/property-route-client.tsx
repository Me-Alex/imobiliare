'use client'

import { useEffect, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { AnnouncementBanner } from '@/components/layout/announcement-banner'
import { SiteHeader } from '@/components/layout/site-header'
import { SiteFooter } from '@/components/layout/site-footer'
import { CookieConsent } from '@/components/layout/cookie-consent'
import { BackToTop } from '@/components/layout/back-to-top'
import { AuthProvider } from '@/contexts/auth-context'
import dynamic from 'next/dynamic'
const GalleryLightbox = dynamic(() => import('@/components/dialogs/gallery-lightbox').then((m) => m.GalleryLightbox))
const PropertyCompare = dynamic(() => import('@/components/property/property-compare').then((m) => m.PropertyCompare))
const FavoritesPanel = dynamic(() => import('@/components/panels/favorites-panel').then((m) => m.FavoritesPanel))
const PriceAlertsPanel = dynamic(() => import('@/components/panels/price-alerts-panel').then((m) => m.PriceAlertsPanel))
const SavedSearchesPanel = dynamic(() => import('@/components/panels/saved-searches-panel').then((m) => m.SavedSearchesPanel))
const NotificationsPanel = dynamic(() => import('@/components/panels/notifications-panel').then((m) => m.NotificationsPanel))
import { useCoinsHydration } from '@/hooks/use-coin-actions'
import { useAppStore } from '@/store/use-app-store'
import { PropertyPage } from '@/views/property-page'
import type { Property } from '@/lib/types'
import { getPageDestination } from '@/lib/route-config'
import { rememberRecentlyViewedProperty } from '@/lib/recently-viewed'

interface PropertyRouteClientProps {
  property: Property
}

function PropertyRouteContent({ property }: PropertyRouteClientProps) {
  useCoinsHydration()
  const [navigationReady, setNavigationReady] = useState(false)
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const [priceAlertsOpen, setPriceAlertsOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [savedSearchesOpen, setSavedSearchesOpen] = useState(false)
  const {
    currentPage,
    lightboxImages,
    lightboxIndex,
    clearLightbox,
  } = useAppStore()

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
      <AnnouncementBanner />
      <SiteHeader
        onOpenFavorites={() => setFavoritesOpen(true)}
        onOpenPriceAlerts={() => setPriceAlertsOpen(true)}
        onOpenNotifications={() => setNotificationsOpen(true)}
        onOpenSavedSearches={() => setSavedSearchesOpen(true)}
      />
      <main id="main-content">
        <PropertyPage initialSlug={property.slug} initialProperty={property} standalone />
      </main>
      <SiteFooter />
      <FavoritesPanel open={favoritesOpen} onOpenChange={setFavoritesOpen} />
      <PriceAlertsPanel open={priceAlertsOpen} onOpenChange={setPriceAlertsOpen} />
      <NotificationsPanel open={notificationsOpen} onOpenChange={setNotificationsOpen} />
      <SavedSearchesPanel open={savedSearchesOpen} onOpenChange={setSavedSearchesOpen} />
      <PropertyCompare />
      <GalleryLightbox
        key={lightboxImages.join(',')}
        images={lightboxImages}
        initialIndex={lightboxIndex}
        open={lightboxImages.length > 0}
        onClose={clearLightbox}
      />
      <CookieConsent />
      <Toaster richColors position="bottom-right" />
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
