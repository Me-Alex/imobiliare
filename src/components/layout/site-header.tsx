'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { useTheme } from 'next-themes'
import {
  Bell,
  BellRing,
  Bookmark,
  Building2,
  ChevronDown,
  CircleDollarSign,
  GitBranch,
  Heart,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  Sun,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Separator } from '@/components/ui/separator'
import { PlatformFlowTree } from '@/components/marketing/platform-flow-tree'
import { useAppStore, type PageKey } from '@/store/use-app-store'
import { useAuth } from '@/contexts/auth-context'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { LS_KEYS } from '@/lib/constants'
import { ACCOUNT_ROLE_DEFINITIONS } from '@/lib/account-roles'
import {
  getAccountMenuItems,
  isAccountWorkspacePage,
  isMarketToolPage,
  MARKET_TOOLS_NAVIGATION,
} from '@/lib/navigation-config'

function useUnreadNotificationsCount() {
  const [count, setCount] = useState(0)

  useEffect(() => {
    const update = () => {
      try {
        const raw = localStorage.getItem(LS_KEYS.NOTIFICATIONS)
        const notifs = raw ? JSON.parse(raw) : []
        setCount(Array.isArray(notifs) ? notifs.filter((n: { read: boolean }) => !n.read).length : 0)
      } catch {
        setCount(0)
      }
    }
    update()
    window.addEventListener('hqs-notifications-updated', update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener('hqs-notifications-updated', update)
      window.removeEventListener('storage', update)
    }
  }, [])

  return count
}

interface SiteHeaderProps {
  onOpenFavorites?: () => void
  onOpenPriceAlerts?: () => void
  onOpenNotifications?: () => void
  onOpenSavedSearches?: () => void
}

export function SiteHeader({
  onOpenFavorites,
  onOpenPriceAlerts,
  onOpenNotifications,
  onOpenSavedSearches,
}: SiteHeaderProps) {
  const [savedSearchCount, setSavedSearchCount] = useState(0)
  const unreadNotifications = useUnreadNotificationsCount()

  useEffect(() => {
    const update = () => {
      try {
        const raw = localStorage.getItem(LS_KEYS.SAVED_SEARCHES)
        const searches = raw ? JSON.parse(raw) : []
        setSavedSearchCount(Array.isArray(searches) ? searches.length : 0)
      } catch {
        setSavedSearchCount(0)
      }
    }
    update()
    window.addEventListener('pm-saved-searches-updated', update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener('pm-saved-searches-updated', update)
      window.removeEventListener('storage', update)
    }
  }, [])

  const { setTheme, resolvedTheme } = useTheme()
  const { favorites, currentPage, navigateTo, balance: coinBalance } = useAppStore()
  const { user, profile, signOut } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [platformMapOpen, setPlatformMapOpen] = useState(false)

  const inWorkspace = Boolean(user && isAccountWorkspacePage(currentPage))
  const accountRole = profile?.role ?? 'CLIENT'
  const isAdmin = Boolean(user && profile?.role === 'ADMIN')
  const roleDefinition = ACCOUNT_ROLE_DEFINITIONS[accountRole]
  const accountMenuItems = getAccountMenuItems(accountRole)
  const marketMenuActive = isMarketToolPage(currentPage)
  const alertsTotal = savedSearchCount + unreadNotifications

  const displayName =
    profile?.fullName?.trim() ||
    (typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '') ||
    'Contul meu'
  const firstName = displayName.split(/\s+/)[0] || 'Cont'

  const handlePublishClick = () => {
    if (user && accountRole === 'CLIENT') {
      navigateTo('servicii')
      return
    }
    navigateTo('adauga-proprietate')
  }

  const handleAuthClick = () => {
    if (user) {
      navigateTo('dashboard')
    } else {
      navigateTo('login')
    }
  }

  const handleSignOut = async () => {
    const result = await signOut()
    if (result.error) {
      toast.error(result.error)
      return
    }
    navigateTo('acasa')
  }

  const handleMobileNav = (page: PageKey) => {
    navigateTo(page)
    setMobileMenuOpen(false)
  }

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-border bg-card/95 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Logo */}
          <button
            type="button"
            onClick={() => navigateTo('acasa')}
            className="flex shrink-0 items-center gap-2 group"
            aria-label="HQS Imobiliare — Acasă"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-transform group-hover:scale-105">
              <Building2 className="h-5 w-5" />
            </div>
            <span className="text-base font-bold tracking-tight sm:text-xl">
              HQS <span className="gradient-text">Imobiliare</span>
            </span>
          </button>

          {/* Desktop Navigation — Reorganized by Human Intent */}
          <nav className="hidden xl:flex items-center gap-0.5 2xl:gap-1" aria-label="Navigare principală">
            {/* 1. Acasă */}
            <button
              type="button"
              onClick={() => navigateTo('acasa')}
              aria-current={currentPage === 'acasa' ? 'page' : undefined}
              className={cn(
                'relative whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-200 2xl:px-3 2xl:text-sm',
                currentPage === 'acasa'
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
              )}
            >
              Acasă
              {currentPage === 'acasa' && (
                <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-primary" />
              )}
            </button>

            {/* 2. Proprietăți */}
            <button
              type="button"
              onClick={() => navigateTo('proprietati')}
              aria-current={
                currentPage === 'proprietati' || currentPage === 'proprietate' ? 'page' : undefined
              }
              className={cn(
                'relative whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-200 2xl:px-3 2xl:text-sm',
                currentPage === 'proprietati' || currentPage === 'proprietate'
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
              )}
            >
              Proprietăți
              {(currentPage === 'proprietati' || currentPage === 'proprietate') && (
                <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-primary" />
              )}
            </button>

            {/* 3. Piață & Calculatoare (Grouped Market Analytics, Zones, AI Valuation, Mortgage Calculator) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-current={marketMenuActive ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring 2xl:gap-1.5 2xl:px-3 2xl:text-sm',
                    marketMenuActive
                      ? 'bg-accent text-foreground'
                      : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                  )}
                >
                  <span>Piață & Calculatoare</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                  {marketMenuActive && (
                    <span className="absolute bottom-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-full bg-primary" />
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-80 rounded-2xl p-2">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Instrumente gratuite de analiză și calcul
                </div>
                {MARKET_TOOLS_NAVIGATION.map((tool) => {
                  const Icon = tool.icon
                  const active = currentPage === tool.page
                  return (
                    <DropdownMenuItem
                      key={tool.page}
                      onClick={() => navigateTo(tool.page)}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-xl px-2.5 py-2.5',
                        active && 'bg-primary/[0.08] text-foreground',
                      )}
                    >
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-medium">
                          <span>{tool.label}</span>
                          {tool.badge ? (
                            <span className="rounded bg-primary/15 px-1.5 py-0.2 text-[10px] font-bold text-primary">
                              {tool.badge}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                          {tool.description}
                        </span>
                      </span>
                    </DropdownMenuItem>
                  )
                })}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* 4. Servicii */}
            <button
              type="button"
              onClick={() => navigateTo('servicii')}
              aria-current={currentPage === 'servicii' ? 'page' : undefined}
              className={cn(
                'relative whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-200 2xl:px-3 2xl:text-sm',
                currentPage === 'servicii'
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
              )}
            >
              Servicii
              {currentPage === 'servicii' && (
                <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-primary" />
              )}
            </button>

            {/* 5. Cum funcționează */}
            <button
              type="button"
              onClick={() => navigateTo('de-ce-noi')}
              aria-current={currentPage === 'de-ce-noi' ? 'page' : undefined}
              className={cn(
                'relative whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-200 2xl:px-3 2xl:text-sm',
                currentPage === 'de-ce-noi'
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
              )}
            >
              Cum funcționează
              {currentPage === 'de-ce-noi' && (
                <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-primary" />
              )}
            </button>

            {/* 6. Harta platformei — Exclusively available to ADMIN */}
            {isAdmin && (
              <button
                type="button"
                aria-label="Harta platformei"
                title="Harta platformei"
                onClick={() => setPlatformMapOpen(true)}
                className="ml-1 inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-primary/25 bg-primary/[0.06] px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/14 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring 2xl:px-3"
              >
                <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="2xl:hidden">Hartă</span>
                <span className="hidden 2xl:inline">Harta platformei</span>
              </button>
            )}
          </nav>

          {/* Right side controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Quick Map trigger on tablet screens — ADMIN only */}
            {isAdmin && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPlatformMapOpen(true)}
                className="hidden sm:inline-flex xl:hidden gap-1.5 text-xs font-semibold text-primary"
              >
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hartă</span>
              </Button>
            )}

            {/* HQS Monede Balance Pill */}
            {user && coinBalance > 0 && (
              <button
                type="button"
                onClick={() => navigateTo('monede')}
                aria-label={`HQS Monede: ${coinBalance}`}
                className="hidden sm:inline-flex h-8.5 items-center gap-1.5 rounded-full border border-primary/25 bg-primary/[0.07] px-2.5 text-xs font-semibold tabular-nums text-primary transition-colors hover:bg-primary/15"
              >
                <CircleDollarSign className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{coinBalance}</span>
              </button>
            )}

            {/* Favorites */}
            <Button
              variant="ghost"
              size="icon"
              className="relative h-9.5 w-9.5"
              aria-label={`Favorite (${favorites.length})`}
              onClick={onOpenFavorites}
            >
              <Heart className="h-4.5 w-4.5" />
              {favorites.length > 0 && (
                <Badge className="absolute -right-1 -top-1 h-5 min-w-5 justify-center px-1 text-xs">
                  {favorites.length}
                </Badge>
              )}
            </Button>

            {/* Salvate & Alerte (Focused strictly on Saved Searches, Price Alerts, Notifications) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="relative hidden gap-1.5 px-2.5 sm:inline-flex"
                  aria-label="Salvate și alerte"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden md:inline">Alerte</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                  {alertsTotal > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary"
                    />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64 rounded-2xl p-1.5">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Urmărire și notificări
                </div>
                <DropdownMenuItem onClick={onOpenSavedSearches} className="gap-2.5 rounded-xl py-2.5">
                  <Bookmark className="h-4 w-4 text-primary" />
                  <span>Căutări salvate</span>
                  {savedSearchCount > 0 && (
                    <Badge variant="secondary" className="ml-auto">
                      {savedSearchCount}
                    </Badge>
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onOpenPriceAlerts} className="gap-2.5 rounded-xl py-2.5">
                  <BellRing className="h-4 w-4 text-primary" />
                  <span>Alerte de preț</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onOpenNotifications} className="gap-2.5 rounded-xl py-2.5">
                  <Bell className="h-4 w-4 text-primary" />
                  <span>Notificări</span>
                  {unreadNotifications > 0 && (
                    <Badge className="ml-auto bg-red-500 text-white border-0">
                      {unreadNotifications > 9 ? '9+' : unreadNotifications}
                    </Badge>
                  )}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Dedicated Theme Toggle Button */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden h-9.5 w-9.5 sm:inline-flex"
              aria-label="Schimbă tema luminoasă sau întunecată"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            >
              <Sun className="h-4.5 w-4.5 dark:hidden" />
              <Moon className="hidden h-4.5 w-4.5 dark:block" />
            </Button>

            {/* Publică anunț button (outside workspace) */}
            {!inWorkspace && (
              <Button
                variant="outline"
                size="sm"
                className="hidden 2xl:inline-flex gap-1.5 h-9 rounded-xl border-primary/35 text-primary hover:bg-primary/10 hover:text-primary"
                onClick={handlePublishClick}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Publică anunț</span>
              </Button>
            )}

            {/* Auth / User Menu with Clear Identity Label */}
            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Meniu utilizator"
                    className={cn(
                      'inline-flex h-9.5 items-center gap-2 rounded-full border border-border/80 bg-card px-1.5 pr-2.5 text-left transition-colors hover:border-primary/40 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      !inWorkspace && 'hidden sm:inline-flex',
                    )}
                  >
                    <Avatar className="h-7 w-7">
                      <AvatarFallback className="bg-primary/12 text-xs font-semibold text-primary">
                        {(displayName || user.email || 'U').charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden md:flex flex-col leading-none">
                      <span className="max-w-20 truncate text-xs font-semibold text-foreground 2xl:max-w-28">
                        {firstName}
                      </span>
                      <span className="mt-0.5 max-w-20 truncate text-[10px] font-medium text-primary 2xl:max-w-28">
                        {roleDefinition.label}
                      </span>
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64 rounded-2xl p-1.5">
                  <div className="px-2.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold">{displayName}</p>
                      <Badge variant="secondary" className="shrink-0 text-xs">
                        {roleDefinition.label}
                      </Badge>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                  </div>
                  <DropdownMenuSeparator />
                  {accountMenuItems.map((item) => {
                    const Icon = item.icon
                    return (
                      <DropdownMenuItem
                        key={item.page}
                        onClick={() => navigateTo(item.page)}
                        className={cn(
                          'gap-2.5 rounded-xl py-2',
                          currentPage === item.page && 'bg-accent font-medium text-foreground',
                        )}
                      >
                        <Icon className="h-4 w-4 text-primary" />
                        <span>{item.label}</span>
                      </DropdownMenuItem>
                    )
                  })}
                  {isAdmin && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => setPlatformMapOpen(true)}
                        className="gap-2.5 rounded-xl py-2"
                      >
                        <GitBranch className="h-4 w-4 text-primary" />
                        <span>Harta platformei</span>
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={handleSignOut}
                    className="gap-2.5 rounded-xl py-2 text-destructive focus:text-destructive"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Deconectare</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button
                variant="default"
                size="sm"
                className="hidden h-9 gap-1.5 rounded-xl sm:inline-flex"
                onClick={() => navigateTo('login')}
              >
                <LogIn className="h-4 w-4" />
                <span>Intră în cont</span>
              </Button>
            )}

            {/* Mobile Menu — Structured into the 4 Clear Platform Branches */}
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn('xl:hidden', inWorkspace && 'hidden')}
                  aria-label="Meniu"
                >
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[min(23rem,100vw)] overflow-y-auto p-4 pb-8">
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2">
                    <Building2 className="h-5 w-5 text-primary" />
                    HQS Imobiliare
                  </SheetTitle>
                </SheetHeader>

                {/* Quick Visual Tree Launcher — ADMIN only */}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      setPlatformMapOpen(true)
                    }}
                    className="mt-4 flex w-full items-center justify-between rounded-xl border border-primary/30 bg-primary/[0.08] px-3.5 py-3 text-left text-sm font-semibold text-primary transition-colors hover:bg-primary/15"
                  >
                    <span className="flex items-center gap-2">
                      <GitBranch className="h-4 w-4" aria-hidden="true" />
                      <span>Deschide harta vizuală a platformei</span>
                    </span>
                  </button>
                )}

                <nav className="mt-5 space-y-5" aria-label="Navigare mobilă">
                  {/* Branch 1: Descoperire */}
                  <div>
                    <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      1. Căutare & Servicii
                    </p>
                    <div className="space-y-1">
                      {(
                        [
                          { label: 'Acasă', page: 'acasa' },
                          { label: 'Catalog proprietăți', page: 'proprietati' },
                          { label: 'Servicii foto, 360° & acte', page: 'servicii' },
                          { label: 'Cum funcționează HQS', page: 'de-ce-noi' },
                        ] as const
                      ).map((item) => {
                        const isActive =
                          currentPage === item.page ||
                          (currentPage === 'proprietate' && item.page === 'proprietati')
                        return (
                          <button
                            key={item.page}
                            type="button"
                            onClick={() => handleMobileNav(item.page)}
                            aria-current={isActive ? 'page' : undefined}
                            className={cn(
                              'flex w-full items-center rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                              isActive
                                ? 'bg-accent text-foreground'
                                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                            )}
                          >
                            {item.label}
                            {isActive && (
                              <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Branch 2: Piață & Calculatoare */}
                  <div>
                    <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      2. Piață & Calculatoare gratuite
                    </p>
                    <div className="space-y-1">
                      {MARKET_TOOLS_NAVIGATION.map((tool) => {
                        const Icon = tool.icon
                        const isActive = currentPage === tool.page
                        return (
                          <button
                            key={tool.page}
                            type="button"
                            onClick={() => handleMobileNav(tool.page)}
                            aria-current={isActive ? 'page' : undefined}
                            className={cn(
                              'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                              isActive
                                ? 'bg-accent text-foreground'
                                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                            )}
                          >
                            <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                            <span>{tool.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </nav>

                <Separator className="my-4" />

                {/* Saved & Alerts */}
                <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  3. Salvate, Alerte & Temă
                </p>
                <div className="space-y-1">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      onOpenFavorites?.()
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <Heart className="h-4 w-4" />
                      Favorite
                    </span>
                    <Badge variant="secondary">{favorites.length}</Badge>
                  </button>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      onOpenSavedSearches?.()
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <Bookmark className="h-4 w-4" />
                      Căutări salvate
                    </span>
                    {savedSearchCount > 0 && (
                      <Badge variant="secondary" className="text-xs">
                        {savedSearchCount}
                      </Badge>
                    )}
                  </button>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      onOpenPriceAlerts?.()
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <BellRing className="h-4 w-4" />
                      Alerte de preț
                    </span>
                  </button>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      onOpenNotifications?.()
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <Bell className="h-4 w-4" />
                      Notificări
                    </span>
                    {unreadNotifications > 0 && (
                      <Badge className="bg-red-500 text-white border-0 text-xs">
                        {unreadNotifications}
                      </Badge>
                    )}
                  </button>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                  >
                    <span className="flex items-center gap-2">
                      <Sun className="h-4 w-4 dark:hidden" />
                      <Moon className="hidden h-4 w-4 dark:block" />
                      Schimbă tema
                    </span>
                  </button>
                </div>

                <Separator className="my-4" />

                {/* Account Section */}
                <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  4. Contul tău
                </p>
                {user ? (
                  <div className="space-y-1">
                    <button
                      type="button"
                      className="flex w-full items-center justify-between rounded-xl bg-muted/50 px-3 py-2.5 text-sm font-medium"
                      onClick={() => {
                        setMobileMenuOpen(false)
                        handleAuthClick()
                      }}
                    >
                      <span className="flex items-center gap-2.5">
                        <Avatar className="h-6 w-6">
                          <AvatarFallback className="bg-primary/10 text-xs text-primary">
                            {(displayName || user.email || 'U').charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span className="flex min-w-0 flex-col items-start">
                          <span className="max-w-36 truncate font-semibold">{displayName}</span>
                          <span className="text-xs text-primary">{roleDefinition.label}</span>
                        </span>
                      </span>
                    </button>
                    {accountMenuItems.map((item) => {
                      const Icon = item.icon
                      return (
                        <button
                          key={item.page}
                          type="button"
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors hover:bg-accent hover:text-foreground',
                            currentPage === item.page
                              ? 'bg-accent text-foreground'
                              : 'text-muted-foreground',
                          )}
                          onClick={() => handleMobileNav(item.page)}
                        >
                          <Icon className="h-4 w-4 text-primary" />
                          {item.label}
                        </button>
                      )
                    })}
                    <button
                      type="button"
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
                      onClick={() => {
                        setMobileMenuOpen(false)
                        void handleSignOut()
                      }}
                    >
                      <LogOut className="h-4 w-4" />
                      Deconectare
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 px-1">
                    <Button
                      className="w-full gap-2 rounded-xl"
                      onClick={() => {
                        setMobileMenuOpen(false)
                        navigateTo('login')
                      }}
                    >
                      <LogIn className="h-4 w-4" />
                      Intră în cont
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full gap-2 rounded-xl"
                      onClick={() => {
                        setMobileMenuOpen(false)
                        handlePublishClick()
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      Publică un anunț
                    </Button>
                  </div>
                )}
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      {/* Interactive Visual Functionality Map Dialog — ADMIN only */}
      {isAdmin && (
        <Dialog open={platformMapOpen} onOpenChange={setPlatformMapOpen}>
          <DialogContent className="max-h-[90vh] sm:max-w-6xl overflow-y-auto p-5 sm:p-7 sm:pr-10">
            <DialogHeader className="sr-only">
              <DialogTitle>Harta vizuală a funcționalităților HQS Imobiliare</DialogTitle>
              <DialogDescription>
                Explorează toți pașii și ramurile platformei și deschide direct orice instrument.
              </DialogDescription>
            </DialogHeader>
            <PlatformFlowTree
              compact
              defaultShowFullTree
              onAfterSelect={() => setPlatformMapOpen(false)}
              onOpenFavorites={onOpenFavorites}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
