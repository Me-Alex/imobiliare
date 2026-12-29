'use client'

import type React from 'react'
import {
  BellRing, BriefcaseBusiness, Building2, CalendarCheck, Check, Clock3, Compass,
  FileText, Flame, Gift, Heart, Megaphone, MessageSquare, Search, ShieldCheck,
  Sparkles, TrendingUp, WalletCards,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { AccountRole } from '@/lib/account-roles'
import type { CoinGuidanceTone } from '@/lib/coins-guidance'
import type { CoinRedemption } from '@/lib/types'

export const EARN_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  view_property: Search,
  favorite: Heart,
  contact_form: MessageSquare,
  book_viewing: CalendarCheck,
  complete_viewing: Check,
  newsletter: BellRing,
  add_property: Sparkles,
  save_search: Search,
  price_alert: BellRing,
}

// Actions with a live server-verified award path (daily claim RPC,
// favorite trigger, appointment status trigger). Anything else must
// not be promised in the UI.
export const VERIFIED_EARN_ACTIONS = new Set([
  'welcome_bonus',
  'daily_login',
  'daily_streak_bonus',
  'favorite',
  'book_viewing',
  'complete_viewing',
])

export const REDEMPTION_STATUS: Record<CoinRedemption['status'], { label: string; className: string }> = {
  REQUESTED: {
    label: 'În verificare',
    className: 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300',
  },
  FULFILLED: {
    label: 'Activată',
    className: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300',
  },
  REJECTED: {
    label: 'Respinsă',
    className: 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300',
  },
  CANCELLED: {
    label: 'Anulată',
    className: 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
  },
}

export const ROLE_ICONS: Record<AccountRole, React.ComponentType<{ className?: string }>> = {
  CLIENT: Compass,
  OWNER: Building2,
  AGENT: BriefcaseBusiness,
  ADMIN: ShieldCheck,
}

export const GUIDANCE_STEP_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  daily: Flame,
  favorite: Heart,
  viewing: CalendarCheck,
  publish: Megaphone,
  performance: TrendingUp,
  portfolio: Building2,
  crm: BriefcaseBusiness,
  redemptions: WalletCards,
  documents: FileText,
}

export const TONE_STYLES: Record<CoinGuidanceTone, {
  card: string
  icon: string
  badge: string
  text: string
}> = {
  amber: {
    card: 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20',
    icon: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
    badge: 'border-amber-200 text-amber-700 dark:border-amber-800 dark:text-amber-300',
    text: 'text-amber-700 dark:text-amber-300',
  },
  emerald: {
    card: 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/20',
    icon: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    badge: 'border-emerald-200 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300',
    text: 'text-emerald-700 dark:text-emerald-300',
  },
  sky: {
    card: 'border-sky-200 bg-sky-50/70 dark:border-sky-900/60 dark:bg-sky-950/20',
    icon: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
    badge: 'border-sky-200 text-sky-700 dark:border-sky-800 dark:text-sky-300',
    text: 'text-sky-700 dark:text-sky-300',
  },
  violet: {
    card: 'border-violet-200 bg-violet-50/70 dark:border-violet-900/60 dark:bg-violet-950/20',
    icon: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
    badge: 'border-violet-200 text-violet-700 dark:border-violet-800 dark:text-violet-300',
    text: 'text-violet-700 dark:text-violet-300',
  },
  rose: {
    card: 'border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/20',
    icon: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    badge: 'border-rose-200 text-rose-700 dark:border-rose-800 dark:text-rose-300',
    text: 'text-rose-700 dark:text-rose-300',
  },
}

export function bucharestDate(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${value.year}-${value.month}-${value.day}`
}


export function StatCard({
  icon: Icon,
  label,
  value,
  suffix = 'monede',
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: number
  suffix?: string
  tone: 'emerald' | 'rose' | 'amber' | 'violet'
}) {
  const tones = {
    emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
    rose: 'bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400',
    amber: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
    violet: 'bg-violet-100 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400',
  }
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <div className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl ${tones[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <p className="text-2xl font-bold tabular-nums">{value.toLocaleString('ro-RO')}</p>
      <p className="text-xs text-muted-foreground">{label} · {suffix}</p>
    </div>
  )
}

export function RedemptionRow({ redemption }: { redemption: CoinRedemption }) {
  const status = REDEMPTION_STATUS[redemption.status]
  return (
    <div className="flex items-center gap-4 rounded-xl border bg-card p-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-950/40">
        <Gift className="h-5 w-5 text-amber-700 dark:text-amber-400" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{redemption.title}</p>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
          <Clock3 className="h-3 w-3" />
          {new Date(redemption.requestedAt).toLocaleDateString('ro-RO')}
          <span>· {redemption.cost} monede</span>
        </p>
      </div>
      <Badge variant="outline" className={status.className}>{status.label}</Badge>
    </div>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed bg-card px-6 py-12 text-center">
      <Icon className="mb-3 h-10 w-10 text-muted-foreground/35" />
      <p className="font-medium">{title}</p>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
    </div>
  )
}
