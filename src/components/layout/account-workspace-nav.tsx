'use client'

import { useRef, useState } from 'react'
import {
  CalendarPlus,
  Check,
  HelpCircle,
  LayoutGrid,
  Plus,
  Search,
  Sparkles,
  User,
  X,
} from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/auth-context'
import { ACCOUNT_ROLE_DEFINITIONS, type AccountRole } from '@/lib/account-roles'
import { getAccountMenuItems, getAccountNavigationGroups } from '@/lib/navigation-config'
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

interface RolePillConfig {
  page: PageKey
  label: string
  stepBadge?: string
}

const ROLE_WORKSPACE_PILLS: Record<AccountRole, readonly RolePillConfig[]> = {
  CLIENT: [
    { page: 'dashboard', label: 'Parcursul meu' },
    { page: 'vizionarile-mele', label: 'Vizionări', stepBadge: '1' },
    { page: 'deal-room', label: 'Oferte', stepBadge: '2' },
    { page: 'documente', label: 'Acte & Semnare', stepBadge: '3' },
    { page: 'monede', label: 'Monede' },
  ],
  OWNER: [
    { page: 'dashboard', label: 'Parcursul meu' },
    { page: 'proprietatile-mele', label: 'Anunțuri', stepBadge: '1' },
    { page: 'owner-dashboard', label: 'Statistici', stepBadge: '2' },
    { page: 'vizionarile-mele', label: 'Vizionări', stepBadge: '3' },
    { page: 'deal-room', label: 'Oferte', stepBadge: '4' },
    { page: 'documente', label: 'Acte', stepBadge: '5' },
  ],
  AGENT: [
    { page: 'dashboard', label: 'Parcursul meu' },
    { page: 'crm', label: 'Clienți', stepBadge: '1' },
    { page: 'vizionarile-mele', label: 'Vizionări', stepBadge: '2' },
    { page: 'deal-room', label: 'Oferte', stepBadge: '3' },
    { page: 'documente', label: 'Acte & Semnare', stepBadge: '4' },
  ],
  ADMIN: [
    { page: 'admin', label: 'Administrare' },
    { page: 'dashboard', label: 'Dosare' },
    { page: 'crm', label: 'Clienți' },
    { page: 'proprietatile-mele', label: 'Portofoliu' },
    { page: 'documente', label: 'Acte' },
  ],
}

export function AccountWorkspaceNavContent({
  role,
  currentPage,
  onNavigate,
}: AccountWorkspaceNavContentProps) {
  const items = getAccountMenuItems(role)
  const current = items.find((item) => item.page === currentPage)
  const pillConfigs = ROLE_WORKSPACE_PILLS[role]
  const primaryPages = pillConfigs.map((pill) => pill.page)
  const quickItems = pillConfigs
    .map((pill) => {
      const item = items.find((entry) => entry.page === pill.page)
      return item ? { ...item, pillLabel: pill.label, stepBadge: pill.stepBadge } : null
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const navigationRef = useRef<HTMLElement>(null)

  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('ro')
  const search = normalize(query.trim())

  const groups = getAccountNavigationGroups(role)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        normalize(`${item.label} ${item.description}`).includes(search),
      ),
    }))
    .filter((group) => group.items.length > 0)

  const changeOpen = (next: boolean) => {
    setOpen(next)
    setQuery('')
  }
  const navigate = (page: PageKey) => {
    setOpen(false)
    onNavigate(page)
  }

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
      <div className="mx-auto flex min-h-[3.25rem] max-w-7xl items-center justify-between gap-2.5 px-4 py-1.5 sm:px-6 lg:px-8">
        {/* Left: Role Identity Pill + Numbered Chronological Workflow Track */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="hidden shrink-0 items-center gap-1.5 rounded-full border border-primary/25 bg-primary/[0.08] px-2.5 py-1 text-[11px] font-semibold tracking-tight text-primary md:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            <span>Spațiu {roleLabel}</span>
          </div>

          <nav
            aria-label="Acces rapid în cont"
            className="scroll-horizontal flex min-w-0 items-center gap-1 overflow-x-auto rounded-xl border border-border/70 bg-muted/45 p-1"
          >
            {quickItems.map((item) => {
              const active = currentPage === item.page
              return (
                <button
                  key={item.page}
                  type="button"
                  onClick={() => navigate(item.page)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8.5 sm:px-3 sm:text-[13px]',
                    active
                      ? 'border border-primary/25 bg-card text-foreground shadow-xs'
                      : 'border border-transparent text-muted-foreground hover:bg-card/55 hover:text-foreground',
                  )}
                >
                  {item.stepBadge ? (
                    <span
                      className={cn(
                        'inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full px-1 text-[10px] font-bold',
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background/90 text-muted-foreground',
                      )}
                      aria-hidden="true"
                    >
                      {item.stepBadge}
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
                  <span className="whitespace-nowrap">{item.pillLabel}</span>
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

        {/* Right: Contextual Quick Action + Workspace Drawer Trigger */}
        <div className="flex shrink-0 items-center gap-2">
          {currentPage !== quickCta.page ? (
            <button
              type="button"
              onClick={() => navigate(quickCta.page)}
              className="hidden h-8.5 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:inline-flex"
            >
              <QuickCtaIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{quickCta.label}</span>
            </button>
          ) : null}

          <Sheet open={open} onOpenChange={changeOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Deschide meniul contului"
                className={cn(
                  'inline-flex h-8.5 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border/80 bg-card px-2.5 text-xs font-medium text-foreground shadow-2xs transition-all hover:border-primary/35 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3 sm:text-[13px]',
                  open && 'border-primary/40 bg-primary/10 text-primary',
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span className="hidden min-[380px]:inline">Toate secțiunile</span>
                <span className="min-[380px]:hidden">Meniu</span>
                {current && !primaryPages.includes(currentPage) ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                ) : null}
              </button>
            </SheetTrigger>

            <SheetContent
              ref={panelRef}
              side="right"
              className="h-dvh w-full gap-0 sm:max-w-md motion-reduce:data-[state=open]:animate-none motion-reduce:data-[state=closed]:animate-none motion-reduce:transition-none"
              overlayClassName="motion-reduce:data-[state=open]:animate-none motion-reduce:data-[state=closed]:animate-none"
              closeLabel="Închide meniul contului"
              closeButtonClassName="top-3 right-3 flex h-11 w-11 items-center justify-center rounded-lg"
              onOpenAutoFocus={(event) => {
                event.preventDefault()
                if (navigationRef.current) navigationRef.current.scrollTop = 0
                panelRef.current
                  ?.querySelector<HTMLButtonElement>('[data-slot="sheet-close-button"]')
                  ?.focus({ preventScroll: true })
              }}
            >
              <SheetHeader className="shrink-0 border-b bg-muted/20 px-5 pb-4 pt-5 pr-16">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {roleLabel}
                  </span>
                </div>
                <SheetTitle className="mt-1 text-lg">Spațiul contului HQS</SheetTitle>
                <SheetDescription>
                  {current
                    ? `Secțiunea activă: ${current.label}`
                    : 'Toate funcționalitățile contului, ordonate pas cu pas'}
                </SheetDescription>
              </SheetHeader>

              <div className="relative mx-4 my-3.5 shrink-0">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  ref={searchRef}
                  type="search"
                  aria-label="Caută o secțiune în cont"
                  placeholder="Caută o secțiune (ex. oferte, acte, profil)…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="h-10 rounded-xl pl-9 pr-10 [&::-webkit-search-cancel-button]:appearance-none"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Șterge căutarea din meniu"
                    onClick={() => {
                      setQuery('')
                      searchRef.current?.focus()
                    }}
                    className="absolute right-0 top-0 flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-ring"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>

              <nav
                ref={navigationRef}
                aria-label="Secțiunile contului"
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4"
              >
                {groups.map((group) => (
                  <section key={group.label} aria-label={group.label} className="mb-5 last:mb-0">
                    <h2 className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {group.label}
                    </h2>
                    <div className="space-y-1">
                      {group.items.map((item) => {
                        const active = currentPage === item.page
                        return (
                          <button
                            key={item.page}
                            type="button"
                            data-page={item.page}
                            onClick={() => navigate(item.page)}
                            aria-current={active ? 'page' : undefined}
                            className={cn(
                              'flex min-h-13 w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                              active
                                ? 'border-primary/30 bg-primary/[0.08] text-foreground shadow-2xs'
                                : 'border-transparent hover:border-border/60 hover:bg-muted/60',
                            )}
                          >
                            <span
                              className={cn(
                                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                                active
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-muted text-muted-foreground',
                              )}
                            >
                              <item.icon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span
                                className={cn(
                                  'block text-sm',
                                  active ? 'font-semibold text-foreground' : 'font-medium',
                                )}
                              >
                                {item.label}
                              </span>
                              <span className="mt-0.5 block text-xs font-normal leading-snug text-muted-foreground">
                                {item.description}
                              </span>
                            </span>
                            {active ? (
                              <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                            ) : null}
                          </button>
                        )
                      })}
                    </div>
                  </section>
                ))}
                {groups.length === 0 ? (
                  <p role="status" className="px-3 py-8 text-center text-sm text-muted-foreground">
                    Nicio secțiune găsită. Încearcă „oferte”, „acte”, „profil” sau șterge căutarea.
                  </p>
                ) : null}
              </nav>

              <div className="shrink-0 border-t bg-muted/15 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  className="flex min-h-10 w-full items-center gap-2.5 rounded-xl border bg-card px-3 text-sm font-medium transition-colors hover:border-primary/35 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    changeOpen(false)
                    useAppStore.getState().setChatOpen(true)
                  }}
                >
                  <HelpCircle className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Consultant virtual & ajutor</span>
                </button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </div>
  )
}
