'use client'

/**
 * Shared admin labels, formatters, cards and the operations cockpit,
 * split from `admin-page.tsx` (the page component stays there).
 * No behavior or copy change.
 */
import type { ElementType, ReactNode } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  FileCheck2,
  Handshake,
  ShieldAlert,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import type { AccountRole } from '@/lib/account-roles'
import type { AdminPropertyStatus } from '@/lib/admin-dashboard'
import type {
  AdminOperationsDestination,
  AdminOperationsFlow,
  AdminOperationsStage,
  AdminOperationsStageState,
} from '@/lib/admin-operations-flow'
import { cn } from '@/lib/utils'

export const ROLE_TONES: Record<AccountRole, string> = {
  CLIENT: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  OWNER: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  AGENT: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  ADMIN: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
}

export const PROPERTY_STATUS_LABELS: Record<AdminPropertyStatus, string> = {
  DRAFT: 'Ciornă',
  PUBLISHED: 'Publicată',
  SOLD: 'Vândută',
  RENTED: 'Închiriată',
  ARCHIVED: 'Arhivată',
}

export const STATUS_LABELS: Record<string, string> = {
  NEW: 'Nou',
  CONTACTED: 'Contactat',
  QUALIFIED: 'Calificat',
  VIEWING: 'Vizionare',
  OFFER: 'Ofertă',
  CONTRACT: 'Contract',
  WON: 'Câștigat',
  CLOSED: 'Închis',
  LOST: 'Pierdut',
  PENDING: 'În așteptare',
  REQUESTED: 'Solicitat',
  CONFIRMED: 'Confirmată',
  CHECKED_IN: 'Prezent',
  COMPLETED: 'Finalizat',
  DONE: 'Finalizat',
  CANCELLED: 'Anulat',
  CANCELLED_BY_CLIENT: 'Anulat de client',
  CANCELLED_BY_AGENT: 'Anulat de agent',
  NO_SHOW: 'Neprezentare',
  ACTIVE: 'Activ',
  ON_HOLD: 'În așteptare',
  REQUIRED: 'Necesar',
  UPLOADED: 'Încărcat',
  UNDER_REVIEW: 'În verificare',
  APPROVED: 'Aprobat',
  REVIEW_REQUIRED: 'Necesită aviz',
  REJECTED: 'Respins',
  WAIVED: 'Exceptat',
  FULFILLED: 'Onorat',
  IN_REVIEW: 'În analiză',
  NEEDS_INFO: 'Necesită informații',
  ARCHIVED: 'Arhivat',
}

export const CLOSED_PROPERTY_STATUSES = new Set<AdminPropertyStatus>(['SOLD', 'RENTED', 'ARCHIVED'])

export type Confirmation = {
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
  run: () => Promise<void>
}

export type AdminTab =
  | 'home'
  | 'tasks'
  | 'people'
  | 'properties'
  | 'transactions'
  | 'settings'
  | 'inbox'
  | 'compliance'
  | 'virtual-tours'
  | 'data-quality'
  | 'audit'

export const ADMIN_SECTION_GROUPS = ['Cozi de lucru', 'Verificări', 'Audit și setări'] as const
export const ADMIN_SECTIONS: { value: AdminTab; label: string; group: typeof ADMIN_SECTION_GROUPS[number]; description: string }[] = [
  { value: 'home', label: 'Priorități', group: 'Cozi de lucru', description: 'Ce necesită atenție acum, în ordinea impactului operațional.' },
  { value: 'tasks', label: 'De rezolvat', group: 'Cozi de lucru', description: 'Toate cozile de lucru într-o singură listă, în ordinea priorității.' },
  { value: 'properties', label: 'Moderare proprietăți', group: 'Cozi de lucru', description: 'Anunțuri de verificat, calitate, publicare și repartizarea către agenți.' },
  { value: 'transactions', label: 'Tranzacții și solicitări', group: 'Cozi de lucru', description: 'Solicitări peste termen, vizionări, tranzacții și documentele aferente.' },
  { value: 'people', label: 'Clienți și agenți', group: 'Cozi de lucru', description: 'Conturile utilizatorilor și drepturile lor de acces.' },
  { value: 'inbox', label: 'Mesaje și abonamente', group: 'Cozi de lucru', description: 'Mesajele primite, abonamentele și alertele de preț înregistrate.' },
  { value: 'compliance', label: 'Conformitate juridică', group: 'Verificări', description: 'Datele agenției, informarea GDPR și avizele documentelor.' },
  { value: 'virtual-tours', label: 'Tururi virtuale', group: 'Verificări', description: 'Verificarea tururilor virtuale asociate proprietăților.' },
  { value: 'data-quality', label: 'Calitatea datelor', group: 'Verificări', description: 'Posibile duplicate, anunțuri publicate fără cerere recentă și date de transparență lipsă.' },
  { value: 'audit', label: 'Jurnal de audit', group: 'Audit și setări', description: 'Istoricul acțiunilor administrative sensibile, pentru verificare ulterioară.' },
  { value: 'settings', label: 'Setări', group: 'Audit și setări', description: 'Configurările și instrumentele agenției.' },
]

export function AdminSectionContent({ value, activeTab, className, children }: { value: AdminTab; activeTab: AdminTab; className?: string; children: ReactNode }) {
  if (value !== activeTab) return null
  return <section id="admin-section-panel" aria-label={ADMIN_SECTIONS.find(section => section.value === value)?.label} className={className}>{children}</section>
}


export type WorkDestination = AdminOperationsDestination
export type PropertyQualityFilter = 'ALL' | 'NEEDS_OPTIMIZATION' | 'UNASSIGNED' | 'READY_TO_PUBLISH'

export type WorkItem = {
  id: string
  title: string
  description: string
  count: number
  priority: 'urgent' | 'normal'
  destination: WorkDestination
  actionLabel: string
  icon: ElementType
}

export type GlobalSearchResult = {
  id: string
  label: string
  meta: string
  kind: string
  tab: AdminTab
  localSearch?: string
  icon: ElementType
}

export function formatDate(value?: string | null) {
  if (!value) return 'Fără termen'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Dată indisponibilă'
  return date.toLocaleString('ro-RO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatPrice(price: number, currency = 'EUR') {
  return new Intl.NumberFormat('ro-RO', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(Number(price) || 0)
}

function statusTone(status: string) {
  if (['ACTIVE', 'PUBLISHED', 'APPROVED', 'FULFILLED', 'COMPLETED', 'DONE', 'WON'].includes(status)) {
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  }
  if (['REJECTED', 'LOST', 'NO_SHOW', 'CANCELLED', 'CANCELLED_BY_CLIENT', 'CANCELLED_BY_AGENT'].includes(status)) {
    return 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
  }
  if (['REQUESTED', 'PENDING', 'REVIEW_REQUIRED', 'UNDER_REVIEW', 'IN_REVIEW', 'NEEDS_INFO'].includes(status)) {
    return 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
  }
  return 'bg-slate-500/10 text-slate-700 dark:text-slate-300'
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={cn('inline-flex rounded-full px-2 py-1 text-[11px] font-semibold', statusTone(status))}>
      {STATUS_LABELS[status] || PROPERTY_STATUS_LABELS[status as AdminPropertyStatus] || status.replaceAll('_', ' ')}
    </span>
  )
}

export function MetricCard({ icon: Icon, label, value, note, tone }: {
  icon: ElementType
  label: string
  value: number | string
  note: string
  tone: string
}) {
  return (
    <div className="animate-rise-in rounded-2xl border bg-card p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight">{value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{note}</p>
        </div>
        <div className={cn('flex h-11 w-11 items-center justify-center rounded-xl', tone)}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  )
}

export function SectionHeader({ icon: Icon, title, description, action }: {
  icon: ElementType
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      {action}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description }: { icon: ElementType; title: string; description: string }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center rounded-2xl border border-dashed p-6 text-center">
      <Icon className="h-8 w-8 text-muted-foreground" />
      <p className="mt-3 text-sm font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>
    </div>
  )
}

const OPERATIONS_STAGE_ICONS: Record<AdminOperationsStage['id'], ElementType> = {
  compliance: ShieldAlert,
  portfolio: Building2,
  transactions: Handshake,
  closing: FileCheck2,
}

const OPERATIONS_STAGE_STATE_META: Record<AdminOperationsStageState, {
  label: string
  icon: ElementType
  className: string
  markerClassName: string
  badgeClassName: string
}> = {
  blocked: {
    label: 'Blocat',
    icon: AlertTriangle,
    className: 'border-rose-300 bg-rose-50/80 dark:border-rose-900/70 dark:bg-rose-950/25',
    markerClassName: 'bg-rose-600 text-white',
    badgeClassName: 'bg-rose-600 text-white hover:bg-rose-600',
  },
  urgent: {
    label: 'Urgent',
    icon: Bell,
    className: 'border-amber-300 bg-amber-50/80 dark:border-amber-900/70 dark:bg-amber-950/25',
    markerClassName: 'bg-amber-700 text-white',
    badgeClassName: 'bg-amber-700 text-white hover:bg-amber-700',
  },
  active: {
    label: 'În lucru',
    icon: Activity,
    className: 'border-primary/25 bg-primary/[0.05]',
    markerClassName: 'bg-primary text-primary-foreground',
    badgeClassName: 'bg-primary text-primary-foreground',
  },
  healthy: {
    label: 'La zi',
    icon: CheckCircle2,
    className: 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/70 dark:bg-emerald-950/25',
    markerClassName: 'bg-emerald-600 text-white',
    badgeClassName: 'bg-emerald-600 text-white hover:bg-emerald-600',
  },
}

export function AdminOperationsCockpit({
  flow,
  onOpenDestination,
}: {
  flow: AdminOperationsFlow
  onOpenDestination: (destination: WorkDestination) => void
}) {
  const PrimaryIcon = OPERATIONS_STAGE_ICONS[flow.primaryStage.id]

  return (
    <Card className="overflow-hidden border-primary/10">
      <CardHeader className="border-b bg-muted/15">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <Badge className="mb-2 w-fit bg-primary/10 text-primary hover:bg-primary/10">
              Cockpit operațional
            </Badge>
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <PrimaryIcon className="h-5 w-5 text-primary" />
              {flow.headline}
            </CardTitle>
            <CardDescription className="mt-1 max-w-3xl leading-6">
              {flow.description}
            </CardDescription>
          </div>
          <div className="min-w-[210px] rounded-2xl border bg-background p-4 shadow-sm">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  etape fără blocaje
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-primary">{flow.healthyStages}/{flow.stages.length}</p>
              </div>
              <Badge variant={flow.activeCount > 0 ? 'secondary' : 'default'}>
                {flow.activeCount > 0 ? `${flow.activeCount} acțiuni` : 'la zi'}
              </Badge>
            </div>
            <Progress value={flow.healthPercent} className="mt-3 h-2" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-4">
        {flow.stages.map((stage) => {
          const StageIcon = OPERATIONS_STAGE_ICONS[stage.id]
          const meta = OPERATIONS_STAGE_STATE_META[stage.state]
          const StatusIcon = meta.icon

          return (
            <button
              key={stage.id}
              type="button"
              onClick={() => onOpenDestination(stage.destination)}
              className={cn(
                'group rounded-2xl border p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                meta.className,
              )}
            >
              <div className="mb-3 flex items-start justify-between gap-3">
                <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl', meta.markerClassName)}>
                  <StageIcon className="h-5 w-5" />
                </span>
                <Badge className={cn('gap-1.5 text-[10px]', meta.badgeClassName)}>
                  <StatusIcon className="h-3 w-3" />
                  {meta.label}
                </Badge>
              </div>
              <p className="text-sm font-semibold">{stage.title}</p>
              <p className="mt-1 line-clamp-3 text-xs leading-5 text-muted-foreground">{stage.description}</p>
              <div className="mt-3 space-y-1.5 border-t border-border/50 pt-3">
                {stage.signals.slice(0, 3).map((signal) => (
                  <p key={signal} className="flex items-start gap-1.5 text-[11px] leading-4 text-muted-foreground">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-60" />
                    {signal}
                  </p>
                ))}
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary">
                {stage.actionLabel}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </span>
            </button>
          )
        })}
      </CardContent>
    </Card>
  )
}
