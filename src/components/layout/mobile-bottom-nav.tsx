'use client'

import { Heart, Home, MapPin, Search, User, type LucideIcon } from 'lucide-react'
import { useAppStore } from '@/store/use-app-store'
import { useAuth } from '@/contexts/auth-context'
import { getPageDestination } from '@/lib/route-config'
import {
  activeBottomNavId,
  resolveBottomNavItems,
  shouldShowBottomNav,
  type BottomNavItemId,
} from '@/lib/mobile-ux'
import { cn } from '@/lib/utils'

const ITEM_ICONS: Record<BottomNavItemId, LucideIcon> = {
  acasa: Home,
  proprietati: Search,
  favorite: Heart,
  zone: MapPin,
  cont: User,
}

/**
 * Mobile bottom navigation (Phase 49): five thumb-reach destinations
 * below lg, where the header nav collapses into the hamburger sheet.
 * Hidden on lg+ (desktop header nav already covers it — no duplicate
 * navigation) and on pages whose own sticky action bar owns the
 * bottom edge (see shouldShowBottomNav). Real links with hrefs, so
 * long-press / open-in-new-tab keep working; in-app clicks route
 * through navigateTo like the header.
 */
export function MobileBottomNav() {
  const { currentPage, navigateTo, favorites } = useAppStore()
  const { user } = useAuth()

  if (!shouldShowBottomNav(currentPage)) return null

  const items = resolveBottomNavItems({ signedIn: Boolean(user) })
  const activeId = activeBottomNavId(currentPage)

  return (
    <nav
      aria-label="Navigare mobilă principală"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {items.map((item) => {
          const Icon = ITEM_ICONS[item.id]
          const isActive = item.id === activeId
          const badge = item.id === 'favorite' && favorites.length > 0 ? favorites.length : null
          return (
            <li key={item.id}>
              <a
                href={getPageDestination(item.page)}
                onClick={(event) => {
                  event.preventDefault()
                  navigateTo(item.page)
                }}
                aria-current={isActive ? 'page' : undefined}
                aria-label={badge ? `${item.label} (${badge})` : undefined}
                className={cn(
                  'relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {isActive && (
                  <span aria-hidden="true" className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-primary" />
                )}
                <span className="relative">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {badge && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-0.5 text-[10px] font-semibold text-white"
                    >
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                </span>
                {item.label}
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
