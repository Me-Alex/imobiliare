'use client'

import { useState, useCallback, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { PageState } from '@/components/ui/page-state'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'
import { AnnouncementBanner } from '@/components/layout/announcement-banner'
import { SiteHeader } from '@/components/layout/site-header'
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav'
import { shouldShowBottomNav } from '@/lib/mobile-ux'
import { AccountWorkspaceNav } from '@/components/layout/account-workspace-nav'
import { SiteFooter } from '@/components/layout/site-footer'
import { CookieConsent } from '@/components/layout/cookie-consent'
import { KeyboardShortcutsHelp } from '@/components/layout/keyboard-shortcuts'
import { BackToTop } from '@/components/layout/back-to-top'
import { MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/auth-context'
import { RoleAccessDenied } from '@/components/account/role-access-denied'
import { canAccessAccountPage, getAllowedRolesForPage } from '@/lib/account-roles'
import { useAppStore, type PageKey } from '@/store/use-app-store'
import { Toaster } from 'sonner'
import { AcasaPage } from '@/views/acasa-page'
import { useCoinsHydration } from '@/hooks/use-coin-actions'
import { useAuthReturnRedirect } from '@/hooks/use-auth-return-redirect'
import { InactiveAccountGate } from '@/components/account/inactive-account-gate'
import { isAccountWorkspacePage } from '@/lib/navigation-config'
import { getPageForPath, legacyPageRedirect } from '@/lib/route-config'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
})

const viewLoading = () => <PageState compact tone="loading" title="Se încarcă pagina" description="Pregătim conținutul pentru tine." />

// Account panels, dialogs and AI chat are lazy: public pages should not
// download them until the user actually opens one (Phase 1 shell split).
const ProfileWorkspace = dynamic(() => import('@/components/account/profile-workspace').then((m) => m.ProfileWorkspace))
const TransactionAccountWorkspace = dynamic(() => import('@/components/account/transaction-account-workspace').then((m) => m.TransactionAccountWorkspace))
const FavoritesPanel = dynamic(() => import('@/components/panels/favorites-panel').then((m) => m.FavoritesPanel))
const PriceAlertsPanel = dynamic(() => import('@/components/panels/price-alerts-panel').then((m) => m.PriceAlertsPanel))
const SavedSearchesPanel = dynamic(() => import('@/components/panels/saved-searches-panel').then((m) => m.SavedSearchesPanel))
const NotificationsPanel = dynamic(() => import('@/components/panels/notifications-panel').then((m) => m.NotificationsPanel))
const PropertyDetailDialog = dynamic(() => import('@/components/property/property-detail-dialog').then((m) => m.PropertyDetailDialog))
const PropertyCompare = dynamic(() => import('@/components/property/property-compare').then((m) => m.PropertyCompare))
const ContactFormDialog = dynamic(() => import('@/components/dialogs/contact-form-dialog').then((m) => m.ContactFormDialog))
const SaveSearchDialog = dynamic(() => import('@/components/dialogs/save-search-dialog').then((m) => m.SaveSearchDialog))
const GalleryLightbox = dynamic(() => import('@/components/dialogs/gallery-lightbox').then((m) => m.GalleryLightbox))
const AIChatWidget = dynamic(() => import('@/components/features/ai-chat-widget').then((m) => m.AIChatWidget))

const ProprietatiPage = dynamic(() => import('@/views/proprietati-page').then((module) => module.ProprietatiPage), { loading: viewLoading })
const AnalizaPage = dynamic(() => import('@/views/analiza-page').then((module) => module.AnalizaPage), { loading: viewLoading })
const ZonePage = dynamic(() => import('@/views/zone-page').then((module) => module.ZonePage), { loading: viewLoading })
const DeCeNoiPage = dynamic(() => import('@/views/de-ce-noi-page').then((module) => module.DeCeNoiPage), { loading: viewLoading })
const CalculatorPage = dynamic(() => import('@/views/calculator-page').then((module) => module.CalculatorPage), { loading: viewLoading })
const LoginPage = dynamic(() => import('@/views/login-page').then((module) => module.LoginPage), { loading: viewLoading })
const AdminPage = dynamic(() => import('@/views/admin-page').then((module) => module.AdminPage), { loading: viewLoading })
const AdaugaProprietatePage = dynamic(() => import('@/views/adauga-proprietate-page').then((module) => module.AdaugaProprietatePage), { loading: viewLoading })
const DisponibilitateStaffPage = dynamic(() => import('@/views/disponibilitate-staff-page').then((module) => module.DisponibilitateStaffPage), { loading: viewLoading })
const DocumentePage = dynamic(() => import('@/views/documente-page').then((module) => module.DocumentePage), { loading: viewLoading })
const ProgramareVizionarePage = dynamic(() => import('@/views/programare-vizionare-page').then((module) => module.ProgramareVizionarePage), { loading: viewLoading })
const VizionarileMelePage = dynamic(() => import('@/views/vizionarile-mele-page').then((module) => module.VizionarileMelePage), { loading: viewLoading })
const DashboardPage = dynamic(() => import('@/views/dashboard-page').then((module) => module.DashboardPage), { loading: viewLoading })
const EvaluarePage = dynamic(() => import('@/views/evaluare-page').then((module) => module.EvaluarePage), { loading: viewLoading })
const ServiciiPage = dynamic(() => import('@/views/servicii-page').then((module) => module.ServiciiPage), { loading: viewLoading })
const MonedePage = dynamic(() => import('@/views/monede-page').then((module) => module.MonedePage), { loading: viewLoading })
const PropertyPage = dynamic(() => import('@/views/property-page').then((module) => module.PropertyPage), { loading: viewLoading })
const CrmPage = dynamic(() => import('@/views/crm-page').then((module) => module.CrmPage), { loading: viewLoading })
const OwnerDashboardPage = dynamic(() => import('@/views/owner-dashboard-page').then((module) => module.OwnerDashboardPage), { loading: viewLoading })
const ProprietatileMelePage = dynamic(() => import('@/views/proprietatile-mele-page').then((module) => module.ProprietatileMelePage), { loading: viewLoading })
const ContactPage = dynamic(() => import('@/views/contact-page').then((module) => module.ContactPage), { loading: viewLoading })
const FavoritePage = dynamic(() => import('@/views/favorite-page').then((module) => module.FavoritePage), { loading: viewLoading })
const CautariSalvatePage = dynamic(() => import('@/views/cautari-salvate-page').then((module) => module.CautariSalvatePage), { loading: viewLoading })
const ZonaPage = dynamic(() => import('@/views/zona-page').then((module) => module.ZonaPage), { loading: viewLoading })
const ComparaPage = dynamic(() => import('@/views/compara-page').then((module) => module.ComparaPage), { loading: viewLoading })

const pageComponents: Record<string, React.ComponentType<Record<string, unknown>>> = {
  acasa: AcasaPage,
  proprietati: ProprietatiPage,
  analiza: AnalizaPage,
  zone: ZonePage,
  'de-ce-noi': DeCeNoiPage,
  calculator: CalculatorPage,
  login: LoginPage,
  admin: AdminPage,
  'adauga-proprietate': AdaugaProprietatePage,
  'disponibilitate-staff': DisponibilitateStaffPage,
  'documente': DocumentePage,
  'programare-vizionare': ProgramareVizionarePage,
  'vizionarile-mele': VizionarileMelePage,
  dashboard: DashboardPage,
  profil: () => null, // Kept separately for the lifetime of the signed-in identity.
  servicii: ServiciiPage,
  evaluare: EvaluarePage,
  monede: MonedePage,
  proprietate: () => <PropertyPage />,
  'deal-room': () => null, // Transaction drafts remain with the signed-in identity across pages.
  crm: CrmPage,
  'owner-dashboard': OwnerDashboardPage,
  'proprietatile-mele': ProprietatileMelePage,
  contact: ContactPage,
  favorite: FavoritePage,
  'cautari-salvate': CautariSalvatePage,
  zona: ZonaPage,
  compara: ComparaPage,
}

// Focused flows keep the shared header, but do not use the public marketing chrome.
const focusedPages = new Set(['login', 'admin', 'adauga-proprietate', 'dashboard', 'profil', 'programare-vizionare', 'disponibilitate-staff', 'vizionarile-mele', 'documente', 'monede', 'deal-room', 'crm', 'owner-dashboard', 'proprietatile-mele', 'favorite', 'cautari-salvate'])

function AppContent({ initialPage = 'acasa' }: { initialPage?: PageKey }) {
  useCoinsHydration()
  useAuthReturnRedirect()
  const { user, profile } = useAuth()
  const {
    currentPage,
    lightboxImages,
    lightboxIndex,
    clearLightbox,
    chatOpen,
    setChatOpen,
    selectedPropertySlug,
    compareList,
  } = useAppStore()
  const [chatEverOpened, setChatEverOpened] = useState(false)
  if (chatOpen && !chatEverOpened) setChatEverOpened(true)
  const [contactOpen, setContactOpen] = useState(false)
  const [contactPropertyTitle, setContactPropertyTitle] = useState('')
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const [priceAlertsOpen, setPriceAlertsOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [savedSearchesOpen, setSavedSearchesOpen] = useState(false)
  const [saveSearchDialogOpen, setSaveSearchDialogOpen] = useState(false)

  // Legacy ?page= links redirect to clean URLs (preserving auth_callback,
  // appointment/deal context and hash tokens); afterwards the pathname is
  // the source of truth and Back/Forward simply re-reads it.
  useEffect(() => {
    if (typeof window === 'undefined') return

    const redirectLegacy = () => {
      const target = legacyPageRedirect(new URL(window.location.href))
      if (target) window.history.replaceState(window.history.state, '', target)
      return target
    }
    redirectLegacy()

    try {
      const routeContext = sessionStorage.getItem('pm-route-viewing-context')
        || sessionStorage.getItem('pm-auth-return-context')
      if (routeContext) {
        try {
          const context = JSON.parse(routeContext) as { propertyId?: string; propertyTitle?: string; vizionarePropertyId?: string; vizionarePropertyTitle?: string }
          const propertyId = context.propertyId || context.vizionarePropertyId
          const propertyTitle = context.propertyTitle || context.vizionarePropertyTitle
          if (propertyId && propertyTitle) {
            useAppStore.getState().setVizionareProperty(propertyId, propertyTitle)
          }
        } catch {
          // Ignore stale route context and continue with the requested page.
        }
        sessionStorage.removeItem('pm-route-viewing-context')
        sessionStorage.removeItem('pm-auth-return-context')
      }
    } catch {
      // Direct links must still work when browser storage is unavailable.
    }

    const syncPageFromUrl = () => {
      redirectLegacy()
      const pathPage = getPageForPath(window.location.pathname)
      const nextPage: PageKey = pathPage && pageComponents[pathPage] ? pathPage : initialPage
      if (useAppStore.getState().currentPage !== nextPage) {
        useAppStore.setState({ currentPage: nextPage })
      }
    }

    syncPageFromUrl()
    window.addEventListener('popstate', syncPageFromUrl)
    return () => window.removeEventListener('popstate', syncPageFromUrl)
  }, [initialPage])

  const handleContact = useCallback((propertyTitle: string) => {
    setContactPropertyTitle(propertyTitle)
    setContactOpen(true)
  }, [])

  const PageComponent = pageComponents[currentPage]
  const isFocusedPage = focusedPages.has(currentPage)
  const pageContent = user && profile && !canAccessAccountPage(profile.role, currentPage)
    ? <RoleAccessDenied currentRole={profile.role} allowedRoles={getAllowedRolesForPage(currentPage)} />
    : PageComponent
      ? <PageComponent onSaveSearch={() => setSaveSearchDialogOpen(true)} />
      : null

  return (
    <div className={`min-h-screen flex flex-col ${shouldShowBottomNav(currentPage) ? 'pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0' : ''}`}>
      <a href="#main-content" className="skip-link">
        Treci la conținutul principal
      </a>
      {/* Consent banner is fixed to the viewport bottom but sits early
          in DOM/tab order (Phase 67): keyboard users reach it right
          after the skip link instead of after the whole footer. */}
      <CookieConsent />
      {!isFocusedPage && <AnnouncementBanner />}
      <SiteHeader onOpenFavorites={() => setFavoritesOpen(true)} onOpenPriceAlerts={() => setPriceAlertsOpen(true)} onOpenNotifications={() => setNotificationsOpen(true)} onOpenSavedSearches={() => setSavedSearchesOpen(true)} />
      <div className={isAccountWorkspacePage(currentPage) && user && profile ? 'mx-auto w-full flex-1' : 'flex-1'}>
      {isAccountWorkspacePage(currentPage) && <AccountWorkspaceNav />}
      <main id="main-content" tabIndex={-1} className="flex-1 min-w-0">
        {/* Page enter transition is CSS (.page-enter); the global
            prefers-reduced-motion rule in globals.css disables it.
            Exit animation intentionally dropped: mode="wait" delayed
            the incoming page by the exit duration. All entrances are
            CSS utilities now (animate-fade-in/rise-in/scale-in/
            slide-up-in); framer-motion was removed in Phase 7. */}
          <div key={currentPage} data-page={currentPage} className="page-enter">
            {currentPage !== 'profil' && currentPage !== 'deal-room' && <InactiveAccountGate enabled={isAccountWorkspacePage(currentPage)}>
              {pageContent}
            </InactiveAccountGate>}
          </div>
        <ProfileWorkspace key={`profile:${user?.id || 'anonymous'}`} active={currentPage === 'profil'} />
        <TransactionAccountWorkspace key={`transactions:${user?.id || 'anonymous'}`} active={currentPage === 'deal-room'} />
      </main>
      </div>
      {!isFocusedPage && <SiteFooter />}
      {selectedPropertySlug && <PropertyDetailDialog onContact={handleContact} />}
      {compareList.length > 0 && <PropertyCompare />}
      {contactOpen && <ContactFormDialog
        open={contactOpen}
        onOpenChange={setContactOpen}
        propertyTitle={contactPropertyTitle}
      />}
      {favoritesOpen && <FavoritesPanel open={favoritesOpen} onOpenChange={setFavoritesOpen} />}
      {priceAlertsOpen && <PriceAlertsPanel open={priceAlertsOpen} onOpenChange={setPriceAlertsOpen} />}
      {notificationsOpen && <NotificationsPanel open={notificationsOpen} onOpenChange={setNotificationsOpen} />}
      {savedSearchesOpen && <SavedSearchesPanel open={savedSearchesOpen} onOpenChange={setSavedSearchesOpen} />}
      {saveSearchDialogOpen && <SaveSearchDialog open={saveSearchDialogOpen} onOpenChange={setSaveSearchDialogOpen} />}
      <MobileBottomNav />
      <KeyboardShortcutsHelp />
      {lightboxImages.length > 0 && <GalleryLightbox
        key={lightboxImages.join(',')}
        images={lightboxImages}
        initialIndex={lightboxIndex}
        open={lightboxImages.length > 0}
        onClose={clearLightbox}
      />}
      <Toaster richColors position="bottom-right" />
      {chatEverOpened ? (
        <AIChatWidget hideLauncher={Boolean(user && isAccountWorkspacePage(currentPage))} open={chatOpen} onOpenChange={setChatOpen} />
      ) : !chatOpen && !(user && isAccountWorkspacePage(currentPage)) && (
        <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 lg:bottom-6 lg:right-6" style={{ zIndex: 35 }}>
          <Button
            size="icon"
            className="h-14 w-14 rounded-full shadow-lg transition-shadow hover:shadow-xl focus-visible:ring-2 focus-visible:ring-emerald-500"
            onClick={() => setChatOpen(true)}
            aria-label="Deschide chat asistent"
          >
            <MessageCircle className="h-6 w-6" />
          </Button>
        </div>
      )}
      {currentPage !== 'profil' && currentPage !== 'deal-room' && <BackToTop />}
    </div>
  )
}

export function PlatformApp({ initialPage = 'acasa' }: { initialPage?: PageKey }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
        disableTransitionOnChange
      >
        <AppContent initialPage={initialPage} />
      </ThemeProvider>
    </QueryClientProvider>
  )
}

