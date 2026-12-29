'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Bell,
  Building2,
  CalendarCheck,
  FileText,
  CheckCheck,
  Trash2,
} from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { loadFromLS, saveToLS, generateId } from '@/lib/storage'
import { LS_KEYS } from '@/lib/constants'
import { useAppStore, type PageKey } from '@/store/use-app-store'
import { useAuth } from '@/contexts/auth-context'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn, formatRelativeTime } from '@/lib/utils'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface NotificationItem {
  id: string
  type:
    | 'property_published'
    | 'vizionare_scheduled'
    | 'vizionare_reminder'
    | 'vizionare_completed'
    | 'document_uploaded'
    | 'document_signed'
    | 'system'
  title: string
  message: string
  read: boolean
  createdAt: string // ISO string
  link?: PageKey // PageKey to navigate to when clicked
  href?: string // Real URL (server alert notifications link to the listing)
  server?: boolean // Produced by the alert runner; read state lives server-side
}

export interface NotificationsPanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

// ─── Constants ────────────────────────────────────────────────────────────────

const LS_KEY = LS_KEYS.NOTIFICATIONS
const MAX_NOTIFICATIONS = 20

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getNotificationIcon(type: NotificationItem['type']) {
  switch (type) {
    case 'property_published':
      return <Building2 className="size-4 shrink-0 text-amber-700" />
    case 'vizionare_scheduled':
    case 'vizionare_reminder':
    case 'vizionare_completed':
      return <CalendarCheck className="size-4 shrink-0 text-emerald-700" />
    case 'document_uploaded':
    case 'document_signed':
      return <FileText className="size-4 shrink-0 text-violet-600" />
    case 'system':
    default:
      return <Bell className="size-4 shrink-0 text-primary" />
  }
}

function loadNotifications(): NotificationItem[] {
  return loadFromLS<NotificationItem[]>(LS_KEY, [])
}

function persistNotifications(notifications: NotificationItem[]): void {
  saveToLS(LS_KEY, notifications)
}

// ─── Exported helper ──────────────────────────────────────────────────────────

export function addNotification(
  notification: Omit<NotificationItem, 'id' | 'read' | 'createdAt'>,
): void {
  const current = loadNotifications()
  const newItem: NotificationItem = {
    ...notification,
    id: generateId(),
    read: false,
    createdAt: new Date().toISOString(),
  }
  // Keep only the newest MAX_NOTIFICATIONS
  const updated = [newItem, ...current].slice(0, MAX_NOTIFICATIONS)
  persistNotifications(updated)
  // Dispatch a custom event so any open panels can refresh
  window.dispatchEvent(new CustomEvent('hqs-notifications-updated'))
}

// ─── Hook: useNotifications ───────────────────────────────────────────────────

function useNotifications() {
  const { session } = useAuth()
  const [localNotifications, setLocalNotifications] = useState<NotificationItem[]>(() =>
    loadFromLS<NotificationItem[]>(LS_KEY, []),
  )
  const [serverNotifications, setServerNotifications] = useState<NotificationItem[]>([])

  // Real alert notifications produced server-side by the alert runner.
  // Local items remain for in-browser events; the two lists are merged.
  useEffect(() => {
    const token = session?.access_token
    if (!token) return
    let cancelled = false
    fetch('/api/notifications', { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.notifications) return
        setServerNotifications(
          data.notifications.map(
            (item: {
              id: string
              kind?: string
              title: string
              message: string
              propertySlug: string
              href?: string
              read: boolean
              createdAt: string
            }) => ({
              id: `server-${item.id}`,
              type: item.kind === 'deal_message' ? ('system' as const) : ('property_published' as const),
              title: item.title,
              message: item.message,
              read: item.read,
              createdAt: item.createdAt,
              href: item.href || `/proprietati/${item.propertySlug}`,
              server: true,
            }),
          ),
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [session?.access_token])

  const notifications = useMemo(
    () => [
      ...(session?.access_token ? serverNotifications : []),
      ...localNotifications,
    ],
    [serverNotifications, localNotifications, session?.access_token],
  )

  // Listen for external notification updates (from addNotification helper)
  useEffect(() => {
    const handler = () => setLocalNotifications(loadNotifications())
    window.addEventListener('hqs-notifications-updated', handler)
    return () => window.removeEventListener('hqs-notifications-updated', handler)
  }, [])

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  )

  const markAllRead = useCallback(() => {
    const token = session?.access_token
    if (token) {
      setServerNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
      fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ all: true }),
      }).catch(() => {})
    }
    setLocalNotifications((prev) => {
      const updated = prev.map((n) => ({ ...n, read: true }))
      persistNotifications(updated)
      window.dispatchEvent(new CustomEvent('hqs-notifications-updated'))
      return updated
    })
  }, [session?.access_token])

  const markOneRead = useCallback((id: string) => {
    const token = session?.access_token
    if (token && id.startsWith('server-')) {
      setServerNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
      )
      fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id: id.slice('server-'.length) }),
      }).catch(() => {})
      return
    }
    setLocalNotifications((prev) => {
      const updated = prev.map((n) =>
        n.id === id ? { ...n, read: true } : n,
      )
      persistNotifications(updated)
      window.dispatchEvent(new CustomEvent('hqs-notifications-updated'))
      return updated
    })
  }, [session?.access_token])

  const clearAll = useCallback(() => {
    setLocalNotifications([])
    persistNotifications([])
    window.dispatchEvent(new CustomEvent('hqs-notifications-updated'))
  }, [])

  return { notifications, unreadCount, markAllRead, markOneRead, clearAll }
}

// ─── Notification row ─────────────────────────────────────────────────────────

function NotificationRow({
  item,
  onRead,
}: {
  item: NotificationItem
  onRead: (id: string) => void
}) {
  const navigateTo = useAppStore((s) => s.navigateTo)

  const handleClick = () => {
    onRead(item.id)
    if (item.href) {
      window.location.href = item.href
    } else if (item.link) {
      navigateTo(item.link)
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'animate-rise-in relative flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left transition-colors hover:bg-accent/60 cursor-pointer',
        !item.read && 'bg-primary/5 border-l-2 border-l-primary',
      )}
    >
      {/* Unread dot */}
      {!item.read && (
        <span className="absolute left-0.5 top-4 size-1.5 rounded-full bg-primary" />
      )}

      {/* Icon */}
      <span className="mt-0.5">{getNotificationIcon(item.type)}</span>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-sm leading-tight',
            !item.read
              ? 'font-semibold text-foreground'
              : 'font-medium text-foreground/80',
          )}
        >
          {item.title}
        </p>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
          {item.message}
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground/70">
          {formatRelativeTime(item.createdAt)}
        </p>
      </div>
    </button>
  )
}

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-muted-foreground">
      <Bell className="size-10 stroke-1" />
      <p className="text-sm font-medium">Nicio notificare</p>
    </div>
  )
}

// ─── Weekly digest (Phase 12) ─────────────────────────────────────────────────
//
// Computed on visit from the account's recorded notifications (last 7
// days). No scheduler is configured and the copy says so; the email is
// sent only on request, at most once per week, through the existing
// sender — unconfigured email is reported, never claimed as sent.

interface DigestResponse {
  status?: string
  summary: string
  digest: {
    total: number
    unread: number
    counts: { priceAlerts: number; savedSearches: number; account: number; other: number }
    windowStart: string
    windowEnd: string
  }
  basis: {
    rowsConsidered: number
    rowBound: number
    truncated: boolean
    activePriceAlerts: number | null
    savedSearchesInAccount: number | null
    savedSearchesState: 'ok' | 'migration_pending' | 'error'
  }
  preference: 'on' | 'off' | 'unknown'
  emailConfigured: boolean
  recordedThisWeek: { emailStatus: string; createdAt: string } | null
}

const DIGEST_STATUS_MESSAGES: Record<string, string> = {
  sent: 'Rezumatul a fost trimis pe email.',
  skipped_not_configured:
    'Emailul nu este configurat pe server, deci rezumatul nu a fost trimis; încercarea a fost înregistrată.',
  failed: 'Trimiterea a eșuat și a fost înregistrată ca atare; nu retrimitem automat în aceeași săptămână.',
  empty: 'Nu ai notificări înregistrate în ultimele 7 zile, deci nu am trimis nimic.',
  opted_out: 'Rezumatul este oprit din Profil → Notificări.',
  already_recorded_this_week:
    'Rezumatul acestei săptămâni a fost deja înregistrat; nu îl trimitem de două ori.',
}

function WeeklyDigestSection() {
  const { session } = useAuth()
  const [data, setData] = useState<DigestResponse | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [sending, setSending] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')

  useEffect(() => {
    const token = session?.access_token
    if (!token) return
    let cancelled = false
    fetch('/api/notifications/digest', { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('digest'))))
      .then((json: DigestResponse) => {
        if (!cancelled) setData(json)
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
    return () => {
      cancelled = true
    }
  }, [session?.access_token])

  if (!session?.access_token) return null

  const sendDigest = async () => {
    const token = session.access_token
    if (!token || sending) return
    setSending(true)
    setStatusMessage('')
    try {
      const res = await fetch('/api/notifications/digest', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      const json = (await res.json().catch(() => null)) as DigestResponse | null
      if (!res.ok || !json) {
        setStatusMessage('Nu am putut trimite rezumatul. Încearcă din nou.')
        return
      }
      setData(json)
      setStatusMessage(
        DIGEST_STATUS_MESSAGES[json.status ?? ''] ?? 'Cererea a fost înregistrată.',
      )
    } catch {
      setStatusMessage('Nu am putut trimite rezumatul. Încearcă din nou.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="border-b px-1 py-3">
      <h4 className="text-xs font-semibold">Rezumatul ultimelor 7 zile</h4>
      {loadError ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Rezumatul nu a putut fi generat acum.
        </p>
      ) : !data ? (
        <p className="mt-1 text-xs text-muted-foreground">Generăm rezumatul…</p>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted-foreground">
            {data.digest.total === 0
              ? 'Nicio notificare înregistrată în ultimele 7 zile. Rezumatul se bazează pe alertele de preț și căutările salvate deja verificate; dacă verificarea nu a rulat, nu apar schimbări noi aici.'
              : data.summary}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground/70">
            Bază: n={data.basis.rowsConsidered} notificări înregistrate
            {data.basis.truncated ? ` (cele mai recente ${data.basis.rowBound})` : ''}
            {data.basis.activePriceAlerts != null
              ? ` · ${data.basis.activePriceAlerts} alerte de preț active`
              : ''}
            {data.basis.savedSearchesInAccount != null
              ? ` · ${data.basis.savedSearchesInAccount} căutări salvate în cont`
              : data.basis.savedSearchesState === 'migration_pending'
                ? ' · căutările salvate în cont așteaptă activarea în baza de date'
                : ''}
            . Generat la vizită; trimiterea automată săptămânală nu este încă programată.
          </p>
          {data.preference === 'off' ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Rezumatul pe email este oprit din Profil → Notificări.
            </p>
          ) : data.recordedThisWeek ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Rezumatul acestei săptămâni a fost deja înregistrat
              {data.recordedThisWeek.emailStatus === 'SENT'
                ? ' și trimis pe email'
                : data.recordedThisWeek.emailStatus === 'SKIPPED_NOT_CONFIGURED'
                  ? '; emailul nu era configurat, deci nu a fost trimis'
                  : data.recordedThisWeek.emailStatus === 'FAILED'
                    ? '; trimiterea a eșuat'
                    : ''}
              .
            </p>
          ) : data.digest.total > 0 ? (
            <Button
              variant="outline"
              size="sm"
              className="mt-2 h-auto px-2 py-1 text-xs"
              disabled={sending}
              onClick={(e) => {
                e.stopPropagation()
                void sendDigest()
              }}
            >
              {sending ? 'Trimitem…' : 'Trimite-mi rezumatul pe email'}
            </Button>
          ) : null}
          {!data.emailConfigured && data.digest.total > 0 && !data.recordedThisWeek && (
            <p className="mt-1 text-[11px] text-muted-foreground/70">
              Emailul nu este configurat pe server; cererea va fi înregistrată ca netrimisă.
            </p>
          )}
        </>
      )}
      {statusMessage && (
        <p className="mt-2 text-xs text-muted-foreground" role="status">
          {statusMessage}
        </p>
      )}
    </div>
  )
}

// ─── Shared list content ─────────────────────────────────────────────────────

function NotificationsList({
  notifications,
  onMarkAllRead,
  onMarkOneRead,
  onClearAll,
  isMobile = false,
}: {
  notifications: NotificationItem[]
  onMarkAllRead: () => void
  onMarkOneRead: (id: string) => void
  onClearAll: () => void
  isMobile?: boolean
}) {
  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b px-1 pb-3">
        <h3
          className={cn('font-semibold', isMobile ? 'text-base' : 'text-sm')}
        >
          Notificări
        </h3>
        {notifications.some((n) => !n.read) && (
          <Button
            variant="ghost"
            size="sm"
            className="h-auto gap-1.5 px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
            onClick={(e) => {
              e.stopPropagation()
              onMarkAllRead()
            }}
          >
            <CheckCheck className="size-3.5" />
            <span className="hidden sm:inline">
              Marchează toate ca citite
            </span>
            <span className="sm:hidden">Marchează citite</span>
          </Button>
        )}
      </div>

      <WeeklyDigestSection />

      {/* Notifications list */}
      {notifications.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="max-h-96 overflow-y-auto notifications-scroll">
          <>
            {notifications.map((item) => (
              <NotificationRow
                key={item.id}
                item={item}
                onRead={onMarkOneRead}
              />
            ))}
          </>
        </div>
      )}

      {/* Footer */}
      {notifications.length > 0 && (
        <div className="border-t pt-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-auto w-full gap-1.5 px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={(e) => {
              e.stopPropagation()
              onClearAll()
            }}
          >
            <Trash2 className="size-3.5" />
            Șterge doar cele locale
          </Button>
        </div>
      )}
    </div>
  )
}

// ─── Desktop dropdown (portal-based) ─────────────────────────────────────────

function DesktopDropdown({
  open,
  onClose,
  children,
}: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)

  // Close on click outside
  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose()
      }
    }
    // Delay to avoid closing on the same click that opened it
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClick)
    }, 0)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('mousedown', handleClick)
    }
  }, [open, onClose])

  // Close on Escape
  useEffect(() => {
    if (!open) return
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (typeof document === 'undefined') return null

  return createPortal(
    <>
      {open && (
        <div
          ref={ref}
          className="fixed right-4 top-14 z-50 w-80 origin-top-right rounded-lg border bg-popover text-popover-foreground p-4 shadow-lg"
        >
          <div className="animate-scale-in">{children}</div>
        </div>
      )}
    </>,
    document.body,
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export function NotificationsPanel({
  open,
  onOpenChange,
}: NotificationsPanelProps) {
  const isMobile = useIsMobile()
  const { notifications, markAllRead, markOneRead, clearAll } =
    useNotifications()

  // Sort by createdAt desc
  const sorted = useMemo(
    () =>
      [...notifications].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [notifications],
  )

  const list = (
    <NotificationsList
      notifications={sorted}
      onMarkAllRead={markAllRead}
      onMarkOneRead={markOneRead}
      onClearAll={clearAll}
      isMobile={isMobile}
    />
  )

  // ── Mobile: Sheet ──
  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-full p-0 sm:max-w-sm">
          <SheetHeader className="sr-only">
            <SheetTitle>Notificări</SheetTitle>
          </SheetHeader>
          <div className="flex h-full flex-col p-4">{list}</div>
        </SheetContent>
      </Sheet>
    )
  }

  // ── Desktop: Portal dropdown ──
  return (
    <DesktopDropdown open={open} onClose={() => onOpenChange(false)}>
      {list}
    </DesktopDropdown>
  )
}