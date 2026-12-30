/**
 * Notification center grouping/filtering (Phase 37) — pure logic.
 *
 * Categories mirror the verified senders only:
 * - alerts       price_drop / new_listing / new_match (alert runner)
 * - saved_search saved_search_new / saved_search_price_drop
 * - viewing      viewing_request (+ legacy browser-local vizionare_*)
 * - deal_message deal_message
 * - offer        deal_offer
 * - digest       weekly_digest
 * - other        anything else, incl. legacy browser-local items
 *                (addNotification has no callers; stored items are
 *                historical and labelled local in the UI)
 *
 * Counts are always derived from the items passed in — the caller
 * states the basis (loaded page vs server total). Nothing here
 * invents a count.
 */

import { t, type Locale } from './i18n'

export type NotificationCategory =
  | 'alerts'
  | 'saved_search'
  | 'viewing'
  | 'deal_message'
  | 'offer'
  | 'digest'
  | 'other'

export const NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = [
  'alerts',
  'saved_search',
  'viewing',
  'deal_message',
  'offer',
  'digest',
  'other',
]

const CATEGORY_LABEL_KEYS = {
  alerts: 'notifications.categoryAlerts',
  saved_search: 'notifications.categorySavedSearch',
  viewing: 'notifications.categoryViewing',
  deal_message: 'notifications.categoryDealMessage',
  offer: 'notifications.categoryOffer',
  digest: 'notifications.categoryDigest',
  other: 'notifications.categoryOther',
} as const

/** Category labels in the account locale (Phase 38). */
export function notificationCategoryLabels(
  locale: Locale = 'ro',
): Record<NotificationCategory, string> {
  return {
    alerts: t(locale, CATEGORY_LABEL_KEYS.alerts),
    saved_search: t(locale, CATEGORY_LABEL_KEYS.saved_search),
    viewing: t(locale, CATEGORY_LABEL_KEYS.viewing),
    deal_message: t(locale, CATEGORY_LABEL_KEYS.deal_message),
    offer: t(locale, CATEGORY_LABEL_KEYS.offer),
    digest: t(locale, CATEGORY_LABEL_KEYS.digest),
    other: t(locale, CATEGORY_LABEL_KEYS.other),
  }
}

/** Romanian labels (default locale), kept for existing callers/tests. */
export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> =
  notificationCategoryLabels('ro')

/** Stored kinds per category; the API uses this for category filters. */
export const NOTIFICATION_KINDS_BY_CATEGORY: Record<
  Exclude<NotificationCategory, 'other'>,
  readonly string[]
> = {
  alerts: ['price_drop', 'new_listing', 'new_match'],
  saved_search: ['saved_search_new', 'saved_search_price_drop'],
  viewing: ['viewing_request'],
  deal_message: ['deal_message'],
  offer: ['deal_offer'],
  digest: ['weekly_digest'],
}

const KIND_TO_CATEGORY = new Map<string, NotificationCategory>(
  Object.entries(NOTIFICATION_KINDS_BY_CATEGORY).flatMap(([category, kinds]) =>
    kinds.map((kind) => [kind, category as NotificationCategory] as const),
  ),
)

/** Category for a server kind or a legacy browser-local type. */
export function categoryForKind(kind: string | null | undefined): NotificationCategory {
  if (!kind) return 'other'
  const mapped = KIND_TO_CATEGORY.get(kind)
  if (mapped) return mapped
  if (kind.startsWith('vizionare_')) return 'viewing'
  return 'other'
}

export function isNotificationCategory(value: unknown): value is NotificationCategory {
  return (
    typeof value === 'string' &&
    (NOTIFICATION_CATEGORIES as readonly string[]).includes(value)
  )
}

export interface NotificationCenterItem {
  id: string
  /** Server kind or legacy local type. */
  kind: string
  title: string
  message: string
  read: boolean
  createdAt: string
}

export interface NotificationFilter {
  category: NotificationCategory | 'all'
  unreadOnly: boolean
  query: string
}

export const EMPTY_NOTIFICATION_FILTER: NotificationFilter = {
  category: 'all',
  unreadOnly: false,
  query: '',
}

export function filterNotifications<T extends NotificationCenterItem>(
  items: readonly T[],
  filter: NotificationFilter,
): T[] {
  const query = filter.query.trim().toLowerCase()
  return items.filter((item) => {
    if (filter.category !== 'all' && categoryForKind(item.kind) !== filter.category) {
      return false
    }
    if (filter.unreadOnly && item.read) return false
    if (
      query &&
      !`${item.title} ${item.message}`.toLowerCase().includes(query)
    ) {
      return false
    }
    return true
  })
}

export interface CategoryCount {
  category: NotificationCategory
  total: number
  unread: number
}

/** Real counts over exactly the items passed in, in category order. */
export function countByCategory(
  items: readonly NotificationCenterItem[],
): CategoryCount[] {
  const counts = new Map<NotificationCategory, CategoryCount>(
    NOTIFICATION_CATEGORIES.map((category) => [
      category,
      { category, total: 0, unread: 0 },
    ]),
  )
  for (const item of items) {
    const entry = counts.get(categoryForKind(item.kind))
    if (!entry) continue
    entry.total += 1
    if (!item.read) entry.unread += 1
  }
  return [...counts.values()]
}

export interface NotificationGroup<T extends NotificationCenterItem> {
  /** Stable key: ISO day (Europe/Bucharest), category, or 'undated'. */
  key: string
  label: string
  items: T[]
  unread: number
}

function sortedDesc<T extends NotificationCenterItem>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const aTime = Date.parse(a.createdAt)
    const bTime = Date.parse(b.createdAt)
    const aValid = Number.isFinite(aTime)
    const bValid = Number.isFinite(bTime)
    if (aValid && bValid) return bTime - aTime
    if (aValid) return -1
    if (bValid) return 1
    return 0
  })
}

const dayKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

function dayLabelFormatter(locale: Locale): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ro-RO', {
    timeZone: 'Europe/Bucharest',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/** Europe/Bucharest calendar day (YYYY-MM-DD), or null if undated. */
export function bucharestDayKey(iso: string): string | null {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return null
  return dayKeyFormatter.format(new Date(time))
}

/**
 * Group by Europe/Bucharest day, newest first. Labels: today /
 * yesterday / full date in the account locale. Undated items land
 * in a final undated group
 * instead of being dropped or dated by guesswork.
 */
export function groupNotificationsByDay<T extends NotificationCenterItem>(
  items: readonly T[],
  now: Date = new Date(),
  locale: Locale = 'ro',
): NotificationGroup<T>[] {
  const todayKey = dayKeyFormatter.format(now)
  const yesterdayKey = dayKeyFormatter.format(new Date(now.getTime() - 86_400_000))
  const groups = new Map<string, NotificationGroup<T>>()
  for (const item of sortedDesc(items)) {
    const dayKey = bucharestDayKey(item.createdAt)
    const key = dayKey ?? 'undated'
    let group = groups.get(key)
    if (!group) {
      const label =
        dayKey === null
          ? t(locale, 'notifications.undated')
          : dayKey === todayKey
            ? t(locale, 'notifications.today')
            : dayKey === yesterdayKey
              ? t(locale, 'notifications.yesterday')
              : dayLabelFormatter(locale).format(new Date(item.createdAt))
      group = { key, label, items: [], unread: 0 }
      groups.set(key, group)
    }
    group.items.push(item)
    if (!item.read) group.unread += 1
  }
  // sortedDesc already yields newest day first; undated sorts last.
  return [...groups.values()]
}

/** Group by category in taxonomy order; empty categories omitted. */
export function groupNotificationsByCategory<T extends NotificationCenterItem>(
  items: readonly T[],
  locale: Locale = 'ro',
): NotificationGroup<T>[] {
  const byCategory = new Map<NotificationCategory, T[]>()
  for (const item of sortedDesc(items)) {
    const category = categoryForKind(item.kind)
    const list = byCategory.get(category) ?? []
    list.push(item)
    byCategory.set(category, list)
  }
  return NOTIFICATION_CATEGORIES.flatMap((category) => {
    const list = byCategory.get(category)
    if (!list || list.length === 0) return []
    return [
      {
        key: category,
        label: notificationCategoryLabels(locale)[category],
        items: list,
        unread: list.filter((item) => !item.read).length,
      },
    ]
  })
}

/**
 * Same-origin path guard for notification click-through (Phase 40).
 * Server hrefs are constructed in /api/notifications, but legacy
 * browser-local items persist an href in localStorage; only a plain
 * same-origin path may ever be assigned to window.location — never
 * an absolute/protocol-relative URL or a javascript:/data: scheme.
 */
export function safeNotificationHref(href: unknown): string | null {
  if (typeof href !== 'string') return null
  if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/\\')) return null
  if (/[\u0000-\u001f\u007f]/.test(href)) return null
  return href
}
