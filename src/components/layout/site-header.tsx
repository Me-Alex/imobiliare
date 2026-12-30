'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { useTheme } from 'next-themes'
import { Bell, BellRing, Bookmark, Building2, Heart, LogIn, LogOut, Menu, Moon, Plus, Sun, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Separator } from '@/components/ui/separator'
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
import { getAccountMenuItems, isAccountWorkspacePage, PUBLIC_NAVIGATION, type NavigationItem } from '@/lib/navigation-config'
import { getPageDestination } from '@/lib/route-config'
import { LanguageSwitcher } from '@/components/language-switcher'
import { localeFromDisplayPreferences, t, type ChromeKey } from '@/lib/i18n'
import type { AccountRole } from '@/lib/account-roles'

function NotificationsBadge() {
  const { session } = useAuth()
  const [localCount, setLocalCount] = useState(0)
  const [serverCount, setServerCount] = useState(0)
  const count = localCount + (session?.access_token ? serverCount : 0)

  // Server alert notifications (produced by the alert runner) count too.
  useEffect(() => {
    const token = session?.access_token
    if (!token) return
    let cancelled = false
    fetch('/api/notifications', { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setServerCount(Number(data.unread) || 0)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [session?.access_token])

  useEffect(() => {
    const update = () => {
      try {
        const raw = localStorage.getItem(LS_KEYS.NOTIFICATIONS)
        const notifs = raw ? JSON.parse(raw) : []
        setLocalCount(Array.isArray(notifs) ? notifs.filter((n: { read: boolean }) => !n.read).length : 0)
      } catch {
        setLocalCount(0)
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

  if (count === 0) return null
  return (
    <Badge className="absolute -top-1 -right-1 h-5 min-w-5 px-1 text-xs flex items-center justify-center bg-destructive text-white dark:text-[#2a0f0d] border-0">
      {count > 9 ? '9+' : count}
    </Badge>
  )
}

interface SiteHeaderProps {
  onOpenFavorites?: () => void
  onOpenPriceAlerts?: () => void
  onOpenNotifications?: () => void
  onOpenSavedSearches?: () => void
}

export function SiteHeader({ onOpenPriceAlerts, onOpenNotifications }: SiteHeaderProps) {
  const [savedSearchCount, setSavedSearchCount] = useState(0)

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
  const { favorites, currentPage, navigateTo } = useAppStore()
  const { user, profile, signOut } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const inWorkspace = Boolean(user && isAccountWorkspacePage(currentPage))
  const accountRole = profile?.role ?? 'CLIENT'
  // Phase 59: signed-in account chrome follows the account-stored
  // locale; signed-out header chrome stays Romanian by design.
  const locale = localeFromDisplayPreferences(profile?.displayPreferences)
  const roleLabelKey: Record<AccountRole, ChromeKey> = {
    CLIENT: 'account.role.client', OWNER: 'account.role.owner',
    AGENT: 'account.role.agent', ADMIN: 'account.role.admin',
  }
  const accountMenuItems = getAccountMenuItems(accountRole, locale)
  const visibleAccountMenuItems = isAccountWorkspacePage(currentPage)
    ? accountMenuItems.filter((item) => item.page === 'profil')
    : accountMenuItems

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
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Logo */}
        <button
          onClick={() => navigateTo('acasa')}
          className="flex shrink-0 items-center gap-2 group" aria-label="HQS Imobiliare — Acasă"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-foreground font-display text-[13px] font-semibold tracking-wide text-background" aria-hidden="true">
            HQS
          </div>
          <span className="text-left leading-none">
            <span className="block font-display text-lg font-semibold tracking-tight sm:text-xl">Imobiliare</span>
            <span className="mt-0.5 hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground sm:block">București</span>
          </span>
        </button>

        {/* Desktop Nav: 5 intent items, usable from lg (1024px) */}
        <nav className="hidden lg:flex items-center gap-0.5" aria-label="Navigare principală">
          {(inWorkspace ? PUBLIC_NAVIGATION.filter(item => item.page === 'proprietati') : PUBLIC_NAVIGATION).map((item) => {
            const isActive = currentPage === item.page
              || (currentPage === 'proprietate' && item.page === 'proprietati')
              || (currentPage === 'zona' && item.page === 'zone')
              || Boolean(item.children?.some((child) => child.page === currentPage))
            const linkClass = cn(
              'px-2.5 py-2 text-sm font-medium rounded-md transition-colors relative whitespace-nowrap',
              isActive ? 'text-foreground bg-accent' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
            )
            if (!item.children?.length) {
              return (
                <a
                  key={item.label}
                  href={getPageDestination(item.page)}
                  onClick={(event) => { event.preventDefault(); navigateTo(item.page) }}
                  aria-current={isActive ? 'page' : undefined}
                  className={linkClass}
                >
                  {item.label}
                </a>
              )
            }
            return (
              <DropdownMenu key={item.label}>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-current={isActive ? 'page' : undefined} className={cn(linkClass, 'inline-flex items-center gap-1')}>
                    {item.label}
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-64">
                  {item.children.map((child: NavigationItem) => (
                    <DropdownMenuItem key={child.label} asChild>
                      <a
                        href={getPageDestination(child.page)}
                        onClick={(event) => { event.preventDefault(); navigateTo(child.page) }}
                        aria-current={currentPage === child.page ? 'page' : undefined}
                        className="py-2.5"
                      >
                        {child.label}
                      </a>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )
          })}
        </nav>

        {/* Right side */}
        <div className="flex items-center gap-2">
          <LanguageSwitcher locale="ro" path={getPageDestination(currentPage)} className="hidden md:flex" />
          <Button variant="ghost" size="icon" className="relative h-10 w-10" aria-label={`Favorite (${favorites.length})`} onClick={() => navigateTo('favorite')}>
            <Heart className="h-5 w-5" />
            {favorites.length > 0 && <Badge className="absolute -right-1 -top-1 h-5 min-w-5 justify-center px-1 text-xs">{favorites.length}</Badge>}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className={cn("hidden gap-2 sm:inline-flex", inWorkspace && "sm:hidden")}>
                {t(locale, 'account.searchAndAlerts')} <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuItem onClick={() => navigateTo('cautari-salvate')} className="gap-2 py-3">
                <Bookmark className="h-4 w-4" /> {t(locale, 'saved.title')}
                {savedSearchCount > 0 && <Badge variant="secondary" className="ml-auto">{savedSearchCount}</Badge>}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onOpenPriceAlerts} className="gap-2 py-3"><BellRing className="h-4 w-4" /> {t(locale, 'alerts.panelTitle')}</DropdownMenuItem>
              <DropdownMenuItem onClick={onOpenNotifications} className="gap-2 py-3">
                <span className="relative"><Bell className="h-4 w-4" /><NotificationsBadge /></span> {t(locale, 'notifications.title')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} className="gap-2 py-3">
                <Sun className="h-4 w-4 dark:hidden" /><Moon className="hidden h-4 w-4 dark:block" /> {t(locale, 'account.changeTheme')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Add Property button (logged in) */}
          {user && !inWorkspace && ['OWNER', 'AGENT', 'ADMIN'].includes(accountRole) && (
            <Button
              variant="default"
              size="sm"
              className="hidden 2xl:flex gap-1.5 h-10"
              onClick={() => navigateTo('adauga-proprietate')}
            >
              <Plus className="h-4 w-4" />
              {t(locale, 'account.nav.addProperty.label')}
            </Button>
          )}

          {/* Auth / User Menu */}
          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className={cn("relative", !inWorkspace && "hidden sm:inline-flex")} aria-label={t(locale, 'account.userMenu')}>
                  <Avatar className="h-7 w-7">
                    <AvatarFallback className="text-xs bg-primary/10 text-primary">
                      {(user.user_metadata?.full_name || user.email || 'U').charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-2 py-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium truncate">{profile?.fullName || user.user_metadata?.full_name || t(locale, 'account.userFallback')}</p>
                    <Badge variant="secondary" className="shrink-0 text-xs">{t(locale, roleLabelKey[accountRole])}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                </div>
                <DropdownMenuSeparator />
                {visibleAccountMenuItems.map((item) => {
                  const Icon = item.icon
                  return (
                    <DropdownMenuItem
                      key={item.page}
                      onClick={() => navigateTo(item.page)}
                      className={cn('gap-2', currentPage === item.page && 'bg-accent text-foreground')}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </DropdownMenuItem>
                  )
                })}
                {inWorkspace && <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigateTo('proprietati')}>{t(locale, 'saved.browseProperties')}</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigateTo('cautari-salvate')}>{t(locale, 'saved.title')}</DropdownMenuItem>
                  <DropdownMenuItem onClick={onOpenPriceAlerts}>{t(locale, 'alerts.panelTitle')}</DropdownMenuItem>
                  <DropdownMenuItem onClick={onOpenNotifications}>{t(locale, 'notifications.title')}</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>{t(locale, 'account.changeTheme')}</DropdownMenuItem>
                </>}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleSignOut} className="gap-2 text-destructive focus:text-destructive">
                  <LogOut className="h-4 w-4" />
                  {t(locale, 'account.signOut')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button variant="outline" className="hidden gap-2 sm:inline-flex" onClick={() => navigateTo('login')}>
              <LogIn className="h-4 w-4" /> Intră în cont
            </Button>
          )}

          {/* Mobile Menu */}
          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className={cn("lg:hidden", inWorkspace && "hidden")} aria-label="Meniu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[min(22rem,100vw)] overflow-y-auto p-4 pb-8">
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-primary" />
                  HQS Imobiliare
                </SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-1 mt-4" aria-label="Navigare mobilă">
                {PUBLIC_NAVIGATION.flatMap((item) => item.children?.length ? item.children : [item]).map((item) => {
                  const isActive = currentPage === item.page || (currentPage === 'proprietate' && item.page === 'proprietati')
                  return (
                    <a
                      key={item.label}
                      href={getPageDestination(item.page)}
                      onClick={(event) => { event.preventDefault(); handleMobileNav(item.page) }}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        'flex items-center rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-accent text-foreground'
                          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                      )}
                    >
                      {item.label}
                      {isActive && (
                        <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />
                      )}
                    </a>
                  )
                })}
              </nav>
              <Separator className="my-4" />
              <LanguageSwitcher locale="ro" path={getPageDestination(currentPage)} className="mb-3 px-3" />
              <Button variant="outline" className="mb-3 w-full gap-2" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
                <Sun className="h-4 w-4 dark:hidden" /><Moon className="hidden h-4 w-4 dark:block" /> {t(locale, 'account.changeTheme')}
              </Button>
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                onClick={() => {
                  setMobileMenuOpen(false)
                  navigateTo('favorite')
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
                className="flex items-center justify-between w-full rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground mt-1"
                onClick={() => {
                  setMobileMenuOpen(false)
                  onOpenNotifications?.()
                }}
              >
                <span className="flex items-center gap-2">
                  <Bell className="h-4 w-4" />
                  Notificări
                </span>
              </button>
              <button
                type="button"
                className="flex items-center justify-between w-full rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground mt-1"
                onClick={() => {
                  setMobileMenuOpen(false)
                  onOpenPriceAlerts?.()
                }}
              >
                <span className="flex items-center gap-2">
                  <Bell className="h-4 w-4" />
                  Alerte de preț
                </span>
              </button>
              <button
                type="button"
                className="flex items-center justify-between w-full rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground mt-1"
                onClick={() => {
                  setMobileMenuOpen(false)
                  navigateTo('cautari-salvate')
                }}
              >
                <span className="flex items-center gap-2">
                  <Bookmark className="h-4 w-4" />
                  Căutări salvate
                </span>
                {savedSearchCount > 0 && (
                  <Badge variant="secondary" className="text-xs">{savedSearchCount}</Badge>
                )}
              </button>
              <button
                type="button"
                className="flex items-center justify-between w-full rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground mt-1"
                onClick={() => {
                  setMobileMenuOpen(false)
                  handleAuthClick()
                }}
              >
                <span className="flex items-center gap-2">
                  {user ? (
                    <>
                      <Avatar className="h-5 w-5">
                        <AvatarFallback className="text-xs bg-primary/10 text-primary">
                          {(user.user_metadata?.full_name || user.email || 'U').charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="flex min-w-0 flex-col items-start">
                        <span className="max-w-32 truncate">{profile?.fullName || user.user_metadata?.full_name || 'Contul meu'}</span>
                        <span className="text-xs text-muted-foreground">{t(locale, roleLabelKey[accountRole])}</span>
                      </span>
                    </>
                  ) : (
                    <><LogIn className="h-4 w-4" />Autentificare</>
                  )}
                </span>
              </button>
              {user && (
                <>
                  {accountMenuItems.map((item) => {
                    const Icon = item.icon
                    return (
                      <button
                        key={item.page}
                        type="button"
                        className={cn(
                          'flex items-center gap-2 w-full rounded-md px-3 py-2.5 text-sm font-medium transition-colors hover:bg-accent hover:text-foreground mt-1',
                          currentPage === item.page ? 'bg-accent text-foreground' : 'text-muted-foreground',
                        )}
                        onClick={() => handleMobileNav(item.page)}
                      >
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    className="flex items-center gap-2 w-full rounded-md px-3 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 mt-1"
                    onClick={() => { setMobileMenuOpen(false); handleSignOut() }}
                  >
                    <LogOut className="h-4 w-4" />
                    Deconectare
                  </button>
                </>
              )}
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}
