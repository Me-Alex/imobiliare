'use client'

import { CalendarPlus, HelpCircle, Plus, User } from 'lucide-react'
import { useAuth } from '@/contexts/auth-context'
import { ACCOUNT_ROLE_DEFINITIONS, type AccountRole } from '@/lib/account-roles'
import { getWorkspaceNavigation } from '@/lib/navigation-config'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/use-app-store'
import type { PageKey } from '@/store/slices/navigation'

export function AccountWorkspaceNav() {
  const { user, profile } = useAuth()
  const { currentPage, navigateTo } = useAppStore()
  if (!user || !profile) return null
  return (
    <AccountWorkspaceNavContent
      role={profile.role}
      currentPage={currentPage}
      onNavigate={navigateTo}
    />
  )
}

interface AccountWorkspaceNavContentProps {
  role: AccountRole
  currentPage: PageKey
  onNavigate: (page: PageKey) => void
}

export function AccountWorkspaceNavContent({
  role,
  currentPage,
  onNavigate,
}: AccountWorkspaceNavContentProps) {
  const items = getWorkspaceNavigation(role)
  const roleLabel = ACCOUNT_ROLE_DEFINITIONS[role].label
  const quickCta =
    role === 'CLIENT'
      ? {
          page: 'programare-vizionare' as PageKey,
          label: 'Programează vizionare',
          icon: CalendarPlus,
        }
      : role === 'OWNER' || role === 'AGENT'
        ? { page: 'adauga-proprietate' as PageKey, label: 'Publică anunț', icon: Plus }
        : { page: 'profil' as PageKey, label: 'Profil', icon: User }
  const QuickCtaIcon = quickCta.icon

  return (
    <div className="sticky top-16 z-30 border-b border-border/80 bg-card/85 backdrop-blur-md">
      <div className="mx-auto flex min-h-[3.25rem] max-w-7xl flex-col gap-1.5 px-3 py-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
          <div className="hidden shrink-0 items-center gap-1.5 rounded-full border border-primary/25 bg-primary/[0.08] px-2.5 py-1 text-[11px] font-semibold tracking-tight text-primary md:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            <span>Spațiu {roleLabel}</span>
          </div>

          <nav
            aria-label="Acces rapid în cont"
            className="flex min-w-0 flex-1 flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-muted/45 p-1 sm:scroll-horizontal sm:flex-nowrap sm:overflow-x-auto"
          >
            {items.map((item) => {
              const active = currentPage === item.page
              return (
                <button
                  key={`${item.page}-${item.shortLabel}`}
                  type="button"
                  data-page={item.page}
                  onClick={() => onNavigate(item.page)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8.5 sm:px-3 sm:text-[13px]',
                    active
                      ? 'border border-primary/25 bg-card text-foreground shadow-xs'
                      : 'border border-transparent text-muted-foreground hover:bg-card/55 hover:text-foreground',
                  )}
                >
                  {item.step ? (
                    <span
                      className={cn(
                        'inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full px-1 text-[10px] font-bold',
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background/90 text-muted-foreground',
                      )}
                      aria-hidden="true"
                    >
                      {item.step}
                    </span>
                  ) : (
                    <item.icon
                      className={cn(
                        'h-3.5 w-3.5 shrink-0 transition-colors',
                        active ? 'text-primary' : 'text-muted-foreground',
                      )}
                      aria-hidden="true"
                    />
                  )}
                  <span className="whitespace-nowrap">{item.shortLabel}</span>
                  {active ? (
                    <span
                      className="absolute inset-x-3 -bottom-[3px] h-[2px] rounded-full bg-primary"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              )
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2">
          {currentPage !== quickCta.page ? (
            <button
              type="button"
              onClick={() => onNavigate(quickCta.page)}
              className="hidden h-8.5 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:inline-flex"
            >
              <QuickCtaIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{quickCta.label}</span>
            </button>
          ) : null}

          <button
            type="button"
            aria-label="Ajutor"
            className="inline-flex h-8.5 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border/80 bg-card px-2.5 text-xs font-medium text-foreground shadow-2xs transition-all hover:border-primary/35 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3 sm:text-[13px]"
            onClick={() => useAppStore.getState().setChatOpen(true)}
          >
            <HelpCircle className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span className="hidden min-[380px]:inline">Ajutor</span>
          </button>
        </div>
      </div>
    </div>
  )
}
