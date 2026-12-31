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
import {
  fillTemplate,
  localeFromDisplayPreferences,
  t,
  type Locale,
} from '@/lib/i18n'

/**
 * Account-stored locale (Phase 38): profile display_preferences.
 * Signed out / absent → Romanian, stated in Profile → Preferences.
 */
function useAccountLocale(): Locale {
  const { profile } = useAuth()
  return localeFromDisplayPreferences(profile?.displayPreferences)
}
import { cn, formatRelativeTime } from '@/lib/utils'
import {
  NOTIFICATION_CATEGORIES,
  categoryForKind,
  notificationCategoryLabels,
  countByCategory,
  filterNotifications,
  groupNotificationsByCategory,
  groupNotificationsByDay,
  safeNotificationHref,
  type NotificationCategory,
} from '@/lib/notification-center'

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
  server?: boolean // Produced by a real sender; read state lives server-side
  kind: string // Server kind, or legacy local type for local items
  category: NotificationCategory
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
    kind: notification.type,
    category: categoryForKind(notification.type),
  }
  // Keep only the newest MAX_NOTIFICATIONS
  const updated = [newItem, ...current].slice(0, MAX_NOTIFICATIONS)
  persistNotifications(updated)
  // Dispatch a custom event so any open panels can refresh
  window.dispatchEvent(new CustomEvent('hqs-notifications-updated'))
}

// ─── Hook: useNotifications ───────────────────────────────────────────────────

interface ServerNotificationsPage {
  notifications: Array<{
    id: string
    kind?: string
    title: string
    message: string
    propertySlug: string
    href?: string
    read: boolean
    createdAt: string
  }>
  unread: number
  total: number
  hasMore: boolean
}

function mapServerItem(item: ServerNotificationsPage['notifications'][number]): NotificationItem {
  const kind = item.kind ?? 'other'
  return {
    id: `server-${item.id}`,
    type: kind === 'deal_message' || kind === 'deal_offer' ? ('system' as const) : ('property_published' as const),
    title: item.title,
    message: item.message,
    read: item.read,
    createdAt: item.createdAt,
    href: item.href || `/proprietati/${item.propertySlug}`,
    server: true,
    kind,
    category: categoryForKind(kind),
  }
}

const SERVER_PAGE_SIZE = 50

function useNotifications() {
  const locale = useAccountLocale()
  const { session } = useAuth()
  const [localNotifications, setLocalNotifications] = useState<NotificationItem[]>(() =>
    loadFromLS<NotificationItem[]>(LS_KEY, []).map((item) => ({
      ...item,
      kind: item.kind ?? item.type,
      category: item.category ?? categoryForKind(item.type),
    })),
  )
  const [serverNotifications, setServerNotifications] = useState<NotificationItem[]>([])
  const [serverState, setServerState] = useState<'idle' | 'loading' | 'error' | 'ok'>('idle')
  const [serverUnread, setServerUnread] = useState<number | null>(null)
  const [serverTotal, setServerTotal] = useState<number | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [actionError, setActionError] = useState('')

  const fetchPage = useCallback(
    async (token: string, offset: number): Promise<ServerNotificationsPage> => {
      const res = await fetch(
        `/api/notifications?limit=${SERVER_PAGE_SIZE}&offset=${offset}`,
        { headers: { Authorization: `Bearer ${token}` } },
      )
      if (!res.ok) throw new Error(`notifications ${res.status}`)
      return (await res.json()) as ServerNotificationsPage
    },
    [],
  )

  // Real notifications produced server-side by the verified senders.
  // Legacy browser-local items are merged and labelled as local.
  useEffect(() => {
    const token = session?.access_token
    if (!token) return
    let cancelled = false
    setServerState('loading')
    fetchPage(token, 0)
      .then((data) => {
        if (cancelled) return
        setServerNotifications(data.notifications.map(mapServerItem))
        setServerUnread(data.unread)
        setServerTotal(data.total)
        setHasMore(data.hasMore)
        setServerState('ok')
      })
      .catch(() => {
        // A failed load is an error state, never a fake empty list.
        if (!cancelled) setServerState('error')
      })
    return () => {
      cancelled = true
    }
  }, [session?.access_token, fetchPage])

  const loadMore = useCallback(async () => {
    const token = session?.access_token
    if (!token || loadingMore || !hasMore) return
    setLoadingMore(true)
    try {
      const data = await fetchPage(token, serverNotifications.length)
      setServerNotifications((prev) => {
        const seen = new Set(prev.map((item) => item.id))
        return [...prev, ...data.notifications.map(mapServerItem).filter((item) => !seen.has(item.id))]
      })
      setServerUnread(data.unread)
      setServerTotal(data.total)
      setHasMore(data.hasMore)
    } catch {
      setActionError(t(locale, 'notifications.loadMoreError'))
    } finally {
      setLoadingMore(false)
    }
  }, [session?.access_token, loadingMore, hasMore, fetchPage, serverNotifications.length, locale])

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

  /**
   * Mark read with real persistence: optimistic locally, verified
   * against the server response, reverted with an error if the
   * server did not persist it. `category` scopes the server update
   * to the active filter; local items follow the same scope.
   */
  const markAllRead = useCallback(
    async (category: NotificationCategory | 'all') => {
      const inScope = (item: NotificationItem) =>
        category === 'all' || item.category === category
      const previousServer = serverNotifications
      const previousLocal = localNotifications
      const previousUnread = serverUnread
      setActionError('')
      setServerNotifications((prev) =>
        prev.map((n) => (inScope(n) ? { ...n, read: true } : n)),
      )
      setLocalNotifications((prev) => {
        const updated = prev.map((n) => (inScope(n) ? { ...n, read: true } : n))
        persistNotifications(updated)
        window.dispatchEvent(new CustomEvent('hqs-notifications-updated'))
        return updated
      })
      const token = session?.access_token
      if (!token) return
      try {
        const res = await fetch('/api/notifications', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(
            category === 'all' ? { all: true } : { all: true, category },
          ),
        })
        if (!res.ok) throw new Error(`mark-all ${res.status}`)
        const data = (await res.json()) as { unread?: number }
        if (typeof data.unread === 'number') setServerUnread(data.unread)
      } catch {
        setServerNotifications(previousServer)
        setLocalNotifications(previousLocal)
        persistNotifications(previousLocal)
        window.dispatchEvent(new CustomEvent('hqs-notifications-updated'))
        setServerUnread(previousUnread)
        setActionError(t(locale, 'notifications.markAllError'))
      }
    },
    [session?.access_token, serverNotifications, localNotifications, serverUnread, locale],
  )

  const markOneRead = useCallback(
    async (id: string) => {
      setActionError('')
      const token = session?.access_token
      if (token && id.startsWith('server-')) {
        const previous = serverNotifications
        setServerNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
        )
        try {
          const res = await fetch('/api/notifications', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ id: id.slice('server-'.length) }),
          })
          if (!res.ok) throw new Error(`mark-one ${res.status}`)
          setServerUnread((prev) => (prev == null ? prev : Math.max(0, prev - 1)))
        } catch {
          setServerNotifications(previous)
          setActionError(t(locale, 'notifications.markOneError'))
        }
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
    },
    [session?.access_token, serverNotifications, locale],
  )

  const clearAll = useCallback(() => {
    setLocalNotifications([])
    persistNotifications([])
    window.dispatchEvent(new CustomEvent('hqs-notifications-updated'))
  }, [])

  return {
    notifications,
    unreadCount,
    markAllRead,
    markOneRead,
    clearAll,
    serverState,
    serverUnread,
    serverTotal,
    hasMore,
    loadMore,
    loadingMore,
    actionError,
  }
}

// ─── Notification row ─────────────────────────────────────────────────────────

function NotificationRow({
  item,
  onRead,
}: {
  item: NotificationItem
  onRead: (id: string) => void
}) {
  const locale = useAccountLocale()
  const navigateTo = useAppStore((s) => s.navigateTo)

  const handleClick = () => {
    onRead(item.id)
    const href = safeNotificationHref(item.href)
    if (href) {
      window.location.href = href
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
          {' · '}
          {notificationCategoryLabels(locale)[item.category]}
          {!item.server ? ` · ${t(locale, 'notifications.localUnsynced')}` : ''}
        </p>
      </div>
    </button>
  )
}

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState() {
  const locale = useAccountLocale()
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-muted-foreground">
      <Bell className="size-10 stroke-1" />
      <p className="text-sm font-medium">{t(locale, 'notifications.empty')}</p>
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

const DIGEST_STATUS_KEYS = {
  sent: 'digest.statusSent',
  skipped_not_configured: 'digest.statusSkippedNotConfigured',
  failed: 'digest.statusFailed',
  empty: 'digest.statusEmpty',
  opted_out: 'digest.statusOptedOut',
  already_recorded_this_week: 'digest.statusAlreadyRecorded',
} as const

function WeeklyDigestSection() {
  const locale = useAccountLocale()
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
        setStatusMessage(t(locale, 'digest.sendError'))
        return
      }
      setData(json)
      const statusKey =
        DIGEST_STATUS_KEYS[json.status as keyof typeof DIGEST_STATUS_KEYS]
      setStatusMessage(
        statusKey ? t(locale, statusKey) : t(locale, 'digest.statusRecorded'),
      )
    } catch {
      setStatusMessage(t(locale, 'digest.sendError'))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="border-b px-1 py-3">
      <h4 className="text-xs font-semibold">{t(locale, 'digest.title')}</h4>
      {loadError ? (
        <p className="mt-1 text-xs text-muted-foreground">
          {t(locale, 'digest.loadError')}
        </p>
      ) : !data ? (
        <p className="mt-1 text-xs text-muted-foreground">{t(locale, 'digest.generating')}</p>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted-foreground">
            {data.digest.total === 0
              ? t(locale, 'digest.emptyBasis')
              : data.summary}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground/70">
            {fillTemplate(locale, 'digest.basis', {
              rows: data.basis.rowsConsidered,
            })}
            {data.basis.truncated
              ? fillTemplate(locale, 'digest.basisTruncated', {
                  bound: data.basis.rowBound,
                })
              : ''}
            {data.basis.activePriceAlerts != null
              ? fillTemplate(locale, 'digest.basisActiveAlerts', {
                  count: data.basis.activePriceAlerts,
                })
              : ''}
            {data.basis.savedSearchesInAccount != null
              ? fillTemplate(locale, 'digest.basisSavedSearches', {
                  count: data.basis.savedSearchesInAccount,
                })
              : data.basis.savedSearchesState === 'migration_pending'
                ? t(locale, 'digest.basisSavedPending')
                : ''}
            {t(locale, 'digest.basisGenerated')}
          </p>
          {data.preference === 'off' ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {t(locale, 'digest.preferenceOff')}
            </p>
          ) : data.recordedThisWeek ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {t(locale, 'digest.recorded')}
              {data.recordedThisWeek.emailStatus === 'SENT'
                ? t(locale, 'digest.recordedSent')
                : data.recordedThisWeek.emailStatus === 'SKIPPED_NOT_CONFIGURED'
                  ? t(locale, 'digest.recordedNotConfigured')
                  : data.recordedThisWeek.emailStatus === 'FAILED'
                    ? t(locale, 'digest.recordedFailed')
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
              {sending ? t(locale, 'digest.sending') : t(locale, 'digest.sendButton')}
            </Button>
          ) : null}
          {!data.emailConfigured && data.digest.total > 0 && !data.recordedThisWeek && (
            <p className="mt-1 text-[11px] text-muted-foreground/70">
              {t(locale, 'digest.emailNotConfiguredNote')}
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
  serverState,
  serverUnread,
  serverTotal,
  hasMore,
  onLoadMore,
  loadingMore,
  actionError,
}: {
  notifications: NotificationItem[]
  onMarkAllRead: (category: NotificationCategory | 'all') => void
  onMarkOneRead: (id: string) => void
  onClearAll: () => void
  isMobile?: boolean
  serverState: 'idle' | 'loading' | 'error' | 'ok'
  serverUnread: number | null
  serverTotal: number | null
  hasMore: boolean
  onLoadMore: () => void
  loadingMore: boolean
  actionError: string
}) {
  const locale = useAccountLocale()
  const categoryLabels = notificationCategoryLabels(locale)
  const [category, setCategory] = useState<NotificationCategory | 'all'>('all')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [query, setQuery] = useState('')
  const [groupBy, setGroupBy] = useState<'day' | 'category'>('day')

  // Counts over the loaded items only; the basis line below states
  // how many of the server total are loaded. No invented totals.
  const categoryCounts = useMemo(() => countByCategory(notifications), [notifications])
  const visible = useMemo(
    () => filterNotifications(notifications, { category, unreadOnly, query }),
    [notifications, category, unreadOnly, query],
  )
  const groups = useMemo(
    () =>
      groupBy === 'day'
        ? groupNotificationsByDay(visible, new Date(), locale)
        : groupNotificationsByCategory(visible, locale),
    [visible, groupBy, locale],
  )
  const visibleUnread = visible.filter((item) => !item.read).length
  const loadedServer = notifications.filter((item) => item.server).length

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b px-1 pb-3">
        <h3 className={cn('font-semibold', isMobile ? 'text-base' : 'text-sm')}>
          {t(locale, 'notifications.title')}
          {serverUnread != null && serverUnread > 0 ? (
            <span className="ml-2 text-xs font-medium text-muted-foreground">
              {fillTemplate(locale, 'notifications.unreadInAccount', {
                count: serverUnread,
              })}
            </span>
          ) : null}
        </h3>
        {visibleUnread > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-auto gap-1.5 px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
            onClick={(e) => {
              e.stopPropagation()
              onMarkAllRead(category)
            }}
          >
            <CheckCheck className="size-3.5" />
            <span>
              {category === 'all'
                ? t(locale, 'notifications.markAllRead')
                : fillTemplate(locale, 'notifications.markCategoryRead', {
                    category: categoryLabels[category],
                  })}
            </span>
          </Button>
        )}
      </div>

      <WeeklyDigestSection />

      {/* Filters: category chips with loaded counts, unread, search */}
      <div className="border-b px-1 py-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label={t(locale, 'notifications.filterLabel')}>
          <button
            type="button"
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
            className={cn(
              'rounded-full border px-2 py-0.5 text-[11px]',
              category === 'all'
                ? 'border-primary bg-primary/10 font-medium text-primary'
                : 'text-muted-foreground hover:bg-accent/60',
            )}
          >
            {t(locale, 'notifications.all')} ({notifications.length})
          </button>
          {NOTIFICATION_CATEGORIES.map((cat) => {
            const count = categoryCounts.find((entry) => entry.category === cat)
            if (!count || count.total === 0) return null
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={category === cat}
                onClick={() => setCategory(cat)}
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[11px]',
                  category === cat
                    ? 'border-primary bg-primary/10 font-medium text-primary'
                    : 'text-muted-foreground hover:bg-accent/60',
                )}
              >
                {categoryLabels[cat]} ({count.total}
                {count.unread > 0
                  ? ` · ${fillTemplate(locale, 'notifications.unreadCount', { count: count.unread })}`
                  : ''}
                )
              </button>
            )
          })}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(locale, 'notifications.searchPlaceholder')}
            aria-label={t(locale, 'notifications.searchLabel')}
            className="min-w-0 flex-1 rounded-md border bg-transparent px-2 py-1 text-xs"
          />
          <button
            type="button"
            aria-pressed={unreadOnly}
            onClick={() => setUnreadOnly((prev) => !prev)}
            className={cn(
              'shrink-0 rounded-full border px-2 py-0.5 text-[11px]',
              unreadOnly
                ? 'border-primary bg-primary/10 font-medium text-primary'
                : 'text-muted-foreground hover:bg-accent/60',
            )}
          >
            {t(locale, 'notifications.unreadOnly')}
          </button>
          <div className="flex shrink-0 overflow-hidden rounded-full border" role="group" aria-label={t(locale, 'notifications.groupLabel')}>
            {(
              [
                ['day', t(locale, 'notifications.groupDay')],
                ['category', t(locale, 'notifications.groupCategory')],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={groupBy === value}
                onClick={() => setGroupBy(value)}
                className={cn(
                  'px-2 py-0.5 text-[11px]',
                  groupBy === value
                    ? 'bg-primary/10 font-medium text-primary'
                    : 'text-muted-foreground hover:bg-accent/60',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {serverTotal != null && (
          <p className="mt-1 text-[11px] text-muted-foreground/70">
            {fillTemplate(locale, 'notifications.showing', {
              loaded: loadedServer,
              total: serverTotal,
            })}
            {notifications.length > loadedServer
              ? fillTemplate(locale, 'notifications.showingPlusLocal', {
                  count: notifications.length - loadedServer,
                })
              : ''}
            {t(locale, 'notifications.countsLoadedNote')}
          </p>
        )}
      </div>

      {actionError && (
        <p className="px-1 py-2 text-xs text-destructive" role="alert">
          {actionError}
        </p>
      )}

      {/* Notifications list */}
      {serverState === 'loading' && notifications.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          {t(locale, 'notifications.loading')}
        </p>
      ) : serverState === 'error' && notifications.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground" role="alert">
          {t(locale, 'notifications.loadError')}
        </p>
      ) : visible.length === 0 ? (
        notifications.length === 0 ? (
          <EmptyState />
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {t(locale, 'notifications.noneForFilter')}
          </p>
        )
      ) : (
        <div className="max-h-96 overflow-y-auto notifications-scroll">
          {groups.map((group) => (
            <section key={group.key} aria-label={group.label}>
              <h4 className="flex items-baseline justify-between px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <span>{group.label}</span>
                <span className="font-normal normal-case">
                  {group.items.length}
                  {group.unread > 0
                    ? ` · ${fillTemplate(locale, 'notifications.unreadCount', { count: group.unread })}`
                    : ''}
                </span>
              </h4>
              {group.items.map((item) => (
                <NotificationRow key={item.id} item={item} onRead={onMarkOneRead} />
              ))}
            </section>
          ))}
          {hasMore && (
            <Button
              variant="ghost"
              size="sm"
              className="h-auto w-full px-2 py-2 text-xs text-muted-foreground hover:text-foreground"
              disabled={loadingMore}
              onClick={(e) => {
                e.stopPropagation()
                onLoadMore()
              }}
            >
              {loadingMore ? t(locale, 'notifications.loadingMore') : t(locale, 'notifications.showMore')}
            </Button>
          )}
        </div>
      )}

      {/* Footer */}
      {notifications.some((item) => !item.server) && (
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
            {t(locale, 'notifications.clearLocal')}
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
  const openerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    openerRef.current = document.activeElement as HTMLElement | null
    const panel = ref.current
    panel?.focus({ preventScroll: true })
    return () => {
      const active = document.activeElement
      const focusInside = Boolean(panel && active && panel.contains(active))
      if (focusInside || active === document.body) {
        openerRef.current?.focus?.({ preventScroll: true })
      }
    }
  }, [open])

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
          role="dialog"
          aria-modal="false"
          aria-label="Notificări"
          tabIndex={-1}
          className="fixed right-4 top-14 z-50 w-80 origin-top-right rounded-lg border bg-popover text-popover-foreground p-4 shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
  const locale = useAccountLocale()
  const isMobile = useIsMobile()
  const {
    notifications,
    markAllRead,
    markOneRead,
    clearAll,
    serverState,
    serverUnread,
    serverTotal,
    hasMore,
    loadMore,
    loadingMore,
    actionError,
  } = useNotifications()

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
      serverState={serverState}
      serverUnread={serverUnread}
      serverTotal={serverTotal}
      hasMore={hasMore}
      onLoadMore={loadMore}
      loadingMore={loadingMore}
      actionError={actionError}
    />
  )

  // ── Mobile: Sheet ──
  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-full p-0 sm:max-w-sm">
          <SheetHeader className="sr-only">
            <SheetTitle>{t(locale, 'notifications.title')}</SheetTitle>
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