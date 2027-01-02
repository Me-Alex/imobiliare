'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  FolderKanban,
  GitBranch,
  Search,
  Sparkles,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageState } from '@/components/ui/page-state'
import { PageContainer, PageShell } from '@/components/layout'
import { PlatformFlowTree } from '@/components/marketing/platform-flow-tree'
import { useAuth } from '@/contexts/auth-context'
import { useAppStore, type PageKey } from '@/store/use-app-store'
import { ACCOUNT_ROLE_DEFINITIONS } from '@/lib/account-roles'
import {
  getAccountGuidance,
  getAccountProcessSteps,
  type AccountGuidanceSnapshot,
} from '@/lib/account-guidance'
import { getAccountCases, groupAccountCases, type AccountCase } from '@/lib/account-cases'
import { openDealRoomForViewing, selectDealRoom } from '@/lib/document-navigation'
import { getAccountMenuItems } from '@/lib/navigation-config'
import { fetchDealRooms, type DealRoom } from '@/lib/transaction-workspace'
import { cn } from '@/lib/utils'
import { listViewings } from '@/lib/viewing-documents'
import type { Vizionare } from '@/lib/types'

const CLOSED_REQUIREMENT_STATUSES = new Set([
  'COMPLETED',
  'SIGNED',
  'APPROVED',
  'WAIVED',
  'CANCELLED',
])

const CLOSED_DEAL_STAGES = new Set(['CLOSED_WON', 'CLOSED_LOST'])

export function DashboardPage() {
  const { user, profile, loading: authLoading } = useAuth()
  const navigateTo = useAppStore((state) => state.navigateTo)
  const favoritesCount = useAppStore((state) => state.favorites.length)
  const coinBalance = useAppStore((state) => state.balance)

  const [viewings, setViewings] = useState<Vizionare[]>([])
  const [rooms, setRooms] = useState<DealRoom[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [showVisualTree, setShowVisualTree] = useState(false)

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const [visits, deals] = await Promise.all([listViewings(), fetchDealRooms()])
      setViewings(visits)
      setRooms(deals)
    } catch {
      setError('Activitatea nu a putut fi încărcată.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void load()
  }, [load])

  const openViewing = (id: string) => {
    navigateTo('vizionarile-mele')
    const url = new URL(window.location.href)
    url.searchParams.set('appointment', id)
    window.history.replaceState(window.history.state, '', url)
  }

  const snapshot = useMemo<AccountGuidanceSnapshot>(() => {
    const activeViewings = viewings.filter(
      (item) => item.status === 'pending' || item.status === 'confirmed',
    ).length
    const activeRooms = rooms.filter(
      (room) =>
        room.status !== 'CANCELLED' &&
        room.status !== 'ARCHIVED' &&
        !CLOSED_DEAL_STAGES.has(room.stage),
    )
    const openRequirements = activeRooms.reduce((sum, room) => {
      const reqs = room.deal_document_requirements ?? []
      const openCount = reqs.filter(
        (req) => !CLOSED_REQUIREMENT_STATUSES.has((req.status || '').toUpperCase()),
      ).length
      return sum + openCount
    }, 0)
    const uniquePropertyIds = new Set<string>([
      ...rooms.map((room) => room.property_id).filter(Boolean),
      ...viewings.map((visit) => visit.propertyId).filter(Boolean),
    ])

    return {
      dataAvailable: !error,
      favorites: favoritesCount,
      activeViewings,
      openRequirements,
      propertyCount: uniquePropertyIds.size,
      totalViews: 0,
      leadCount: activeRooms.filter((room) => room.stage === 'NEW' || room.stage === 'QUALIFIED').length,
      activeDeals: activeRooms.length,
    }
  }, [error, favoritesCount, rooms, viewings])

  if (authLoading || loading) {
    return (
      <PageShell>
        <PageContainer className="py-8">
          <PageState tone="loading" title="Încărcăm parcursul și activitatea ta" />
        </PageContainer>
      </PageShell>
    )
  }

  if (!user || !profile) {
    return (
      <PageShell>
        <PageContainer className="py-8">
          <PageState
            title="Intră în cont"
            description="Autentifică-te pentru a vedea pașii tranzacției, vizionările și documentele tale."
            action={<Button onClick={() => navigateTo('login')}>Autentificare</Button>}
          />
        </PageContainer>
      </PageShell>
    )
  }

  const roleDef = ACCOUNT_ROLE_DEFINITIONS[profile.role]
  const processSteps = getAccountProcessSteps(profile.role, snapshot)
  const guidance = getAccountGuidance(profile.role, snapshot)
  const toolCards = getAccountMenuItems(profile.role).filter((item) => item.page !== 'dashboard')

  const cases = getAccountCases(viewings, rooms, profile.role, user.id)
  const matches = (item: AccountCase) =>
    `${item.title} ${item.person}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .includes(
        search
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .trim(),
      )
  const active = cases.filter((item) => !item.closed && matches(item))
  const closed = cases.filter((item) => item.closed && matches(item))

  const start =
    profile.role === 'CLIENT'
      ? { page: 'proprietati' as PageKey, label: 'Caută o proprietate' }
      : profile.role === 'OWNER'
        ? { page: 'adauga-proprietate' as PageKey, label: 'Publică un anunț nou' }
        : profile.role === 'AGENT'
          ? { page: 'crm' as PageKey, label: 'Clienți & Solicitări' }
          : { page: 'admin' as PageKey, label: 'Panou administrare' }

  const getBadgeForTool = (page: PageKey): string | null => {
    if (page === 'vizionarile-mele' && snapshot.activeViewings > 0) {
      return `${snapshot.activeViewings} active`
    }
    if (page === 'deal-room' && snapshot.activeDeals > 0) {
      return `${snapshot.activeDeals} în lucru`
    }
    if (page === 'documente' && snapshot.openRequirements > 0) {
      return `${snapshot.openRequirements} de rezolvat`
    }
    if (page === 'monede' && coinBalance > 0) {
      return `${coinBalance} monede`
    }
    return null
  }

  const renderCase = (item: AccountCase, showTitle = true) => (
    <button
      key={item.id}
      aria-label={`${item.title}: ${item.status}`}
      data-case-id={item.id}
      type="button"
      className="group flex min-h-22 w-full items-center justify-between gap-4 rounded-xl border border-border/70 bg-background/80 px-4 py-4 text-left transition-all hover:border-primary/40 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => {
        if (item.target === 'viewing' && item.appointmentId) {
          openViewing(item.appointmentId)
        } else if (item.dealId && item.appointmentId) {
          openDealRoomForViewing(navigateTo, item.appointmentId, item.dealId)
        } else if (item.dealId) {
          navigateTo('deal-room')
          selectDealRoom(item.dealId, null)
        }
      }}
    >
      <span className="min-w-0">
        {showTitle && <span className="block font-semibold text-foreground">{item.title}</span>}
        {item.person && profile.role !== 'CLIENT' && (
          <span className="mt-0.5 block text-xs text-muted-foreground">{item.person}</span>
        )}
        {item.detail && (
          <span className="mt-0.5 block text-xs text-muted-foreground">{item.detail}</span>
        )}
        <span className="mt-1.5 block text-sm text-muted-foreground">{item.status}</span>
        <span className="mt-1.5 inline-flex items-center gap-1 text-sm font-semibold text-primary">
          <span>{item.actionLabel}</span>
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
    </button>
  )

  const isAdmin = profile.role === 'ADMIN'

  return (
    <PageShell>
      <PageContainer className="space-y-8 py-8">
        {/* 1. Clear Role Header */}
        <header className="flex flex-col gap-4 rounded-3xl border border-border/80 bg-card p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="bg-primary/12 text-primary">
                Spațiu {roleDef.label}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {profile.fullName || user.email}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Parcursul meu pe HQS Imobiliare
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {roleDef.description} Urmează pașii de mai jos în ordine sau intră direct în secțiunea dorită.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 rounded-xl"
                aria-expanded={showVisualTree}
                onClick={() => setShowVisualTree((prev) => !prev)}
              >
                <GitBranch className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>{showVisualTree ? 'Ascunde harta platformei' : 'Harta completă a platformei'}</span>
              </Button>
            )}
            <Button size="sm" className="gap-1.5 rounded-xl" onClick={() => navigateTo(start.page)}>
              <span>{start.label}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </header>

        {/* Inline Interactive Platform Visual Tree — ADMIN only */}
        {isAdmin && showVisualTree ? (
          <div className="rounded-3xl border border-primary/25 bg-card/70 p-4 sm:p-6">
            <PlatformFlowTree
              compact
              defaultShowFullTree
              onAfterSelect={() => setShowVisualTree(false)}
            />
          </div>
        ) : null}

        {/* 2. Recommended Next Step + Visual Numbered Journey Flow */}
        <section aria-label="Pașii parcursului tău" className="space-y-4">
          {/* Highlighted Recommended Next Step */}
          <div
            className={cn(
              'flex flex-col gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between',
              guidance.priority === 'high'
                ? 'border-amber-500/40 bg-amber-500/[0.06]'
                : 'border-primary/30 bg-primary/[0.06]',
            )}
          >
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pasul recomandat acum</span>
              </div>
              <h2 className="mt-1 text-lg font-bold text-foreground">{guidance.title}</h2>
              <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">
                {guidance.description}
              </p>
            </div>
            <Button
              className="shrink-0 gap-2 rounded-xl"
              onClick={() => navigateTo(guidance.page)}
            >
              <span>{guidance.actionLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          {/* Connected Step-by-Step Progress Cards */}
          <ol
            className={cn(
              'grid grid-cols-1 gap-3 sm:grid-cols-2',
              processSteps.length >= 5 ? 'xl:grid-cols-5' : 'xl:grid-cols-4',
            )}
          >
            {processSteps.map((step, index) => {
              const isDone = step.status === 'done'
              const isActive = step.status === 'active'
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    onClick={() => navigateTo(step.page)}
                    aria-current={isActive ? 'step' : undefined}
                    className={cn(
                      'flex h-full w-full flex-col justify-between rounded-2xl border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isActive
                        ? 'border-primary/45 bg-card shadow-sm ring-1 ring-primary/15'
                        : isDone
                          ? 'border-emerald-500/25 bg-emerald-500/[0.04] hover:border-primary/35'
                          : 'border-border/75 bg-card/70 hover:border-primary/35 hover:bg-card',
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-xs font-bold',
                            isActive
                              ? 'bg-primary text-primary-foreground'
                              : isDone
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-muted text-muted-foreground',
                          )}
                        >
                          {isDone ? '✓' : index + 1}
                        </span>
                        <span
                          className={cn(
                            'text-[11px] font-semibold',
                            isActive
                              ? 'text-primary'
                              : isDone
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-muted-foreground',
                          )}
                        >
                          {isActive ? 'Pasul actual' : isDone ? 'Parcurs' : 'Urmează'}
                        </span>
                      </div>

                      <h3 className="mt-2.5 text-sm font-bold text-foreground">
                        {step.label}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {step.description}
                      </p>
                    </div>

                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary">
                      <span>{step.actionLabel}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </section>

        {/* 3. Active & Closed Dossiers */}
        <section
          aria-label="Dosare în lucru"
          className="rounded-3xl border border-border/80 bg-card p-5 shadow-2xs sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <FolderKanban className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-bold tracking-tight">
                  Dosare și programări în lucru
                </h2>
                <p className="text-xs text-muted-foreground">
                  Toate vizionările, ofertele și documentele active grupate pe proprietate
                </p>
              </div>
            </div>
            {active.length > 0 && (
              <Badge variant="secondary">{active.length} active</Badge>
            )}
          </div>

          {error ? (
            <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
              <p className="text-sm font-medium text-destructive">{error}</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
                Încearcă din nou
              </Button>
            </div>
          ) : (
            <>
              {cases.length > 4 && (
                <div className="relative mb-4">
                  <Search
                    className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    aria-label="Caută un dosar"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Caută după proprietate sau persoană…"
                    className="pl-9 rounded-xl"
                  />
                </div>
              )}

              <div className="space-y-4">
                {groupAccountCases(active).map((group) => (
                  <article
                    key={group.id}
                    className="rounded-2xl border border-border/60 bg-muted/20 p-4"
                  >
                    <h3 className="mb-3 text-base font-semibold text-foreground">
                      {group.title}
                    </h3>
                    {renderCase(group.cases[0], false)}
                    {group.cases.length > 1 && (
                      <details className="mt-2">
                        <summary className="cursor-pointer py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
                          Alte programări și dosare pentru această proprietate · {group.cases.length - 1}
                        </summary>
                        <div className="mt-2 space-y-2">
                          {group.cases.slice(1).map((item) => renderCase(item, false))}
                        </div>
                      </details>
                    )}
                  </article>
                ))}

                {!active.length && (
                  <div className="rounded-2xl border border-dashed border-border bg-muted/15 px-4 py-8 text-center">
                    <p className="text-sm font-medium text-foreground">
                      {search
                        ? 'Niciun dosar găsit pentru această căutare.'
                        : 'Nu ai încă vizionări sau dosare în lucru.'}
                    </p>
                    <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                      {profile.role === 'CLIENT'
                        ? 'Când programezi o vizionare sau trimiți o ofertă pentru o locuință, întregul parcurs apare automat aici.'
                        : 'Când apar programări de vizionare sau oferte noi, le vei putea gestiona pas cu pas din această listă.'}
                    </p>
                    {!search && (
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        <Button size="sm" className="rounded-xl" onClick={() => navigateTo(start.page)}>
                          {start.label}
                        </Button>
                        {profile.role === 'CLIENT' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="rounded-xl"
                            onClick={() => navigateTo('programare-vizionare')}
                          >
                            Programează o vizionare
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {closed.length > 0 && (
                <details className="mt-5 border-t border-border/60 pt-3">
                  <summary className="cursor-pointer py-2 text-sm font-medium text-muted-foreground hover:text-foreground">
                    Dosare închise · {closed.length}
                  </summary>
                  <div className="mt-3 space-y-2">
                    {closed.map((item) => renderCase(item))}
                  </div>
                </details>
              )}
            </>
          )}
        </section>

        {/* 4. All Role Tools Explained Clearly */}
        <section aria-label="Toate secțiunile contului tău" className="space-y-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">
              Toate instrumentele contului tău
            </h2>
            <p className="text-xs text-muted-foreground sm:text-sm">
              Fiecare buton explicat pe înțelesul tuturor — intră direct unde ai nevoie
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {toolCards.map((tool) => {
              const ToolIcon = tool.icon
              const countBadge = getBadgeForTool(tool.page)
              return (
                <button
                  key={tool.page}
                  type="button"
                  onClick={() => navigateTo(tool.page)}
                  className="group flex items-start gap-3.5 rounded-2xl border border-border/75 bg-card p-4 text-left shadow-2xs transition-all hover:border-primary/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                    <ToolIcon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground group-hover:text-primary">
                        {tool.label}
                      </span>
                      {countBadge ? (
                        <Badge variant="secondary" className="shrink-0 text-[11px]">
                          {countBadge}
                        </Badge>
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40 group-hover:text-primary" aria-hidden="true" />
                      )}
                    </span>
                    <span className="mt-1 block text-xs leading-snug text-muted-foreground">
                      {tool.description}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      </PageContainer>
    </PageShell>
  )
}
