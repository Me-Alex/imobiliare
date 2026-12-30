/**
 * Weekly digest (Phase 12) — pure computation, no I/O.
 *
 * Basis (verified inventory, 2026-12-29): the only per-user record of
 * "what changed for me" is D1 `AlertNotification`, written by the alert
 * runner from recorded `property_price_history` events matched against
 * price alerts (new_listing / new_match / price_drop) and saved searches
 * (saved_search_new / saved_search_price_drop), plus deal_message /
 * viewing_request fan-out rows. The digest is a computed view over those
 * rows for the last 7 days — it does NOT re-scan price history (that
 * would double-count the same events) and it invents nothing: if the
 * runner has not run, the digest honestly shows only recorded rows.
 *
 * Scheduling honesty: there is no configured scheduler for this digest
 * (same OpenNext constraint as the alert runner — no verified scheduled
 * handler). The digest is generated on visit; the email is sent only
 * when the signed-in user asks for it, at most once per ISO week
 * (Europe/Bucharest), deduped by a UNIQUE dedupeKey on the recorded
 * digest row. Email goes through the existing sender only
 * (RESEND_API_KEY + NOTIFICATION_FROM_EMAIL); unconfigured sends are
 * recorded SKIPPED_NOT_CONFIGURED, never claimed as sent.
 *
 * Locale (Phase 38): caller's account preference
 * (display_preferences.locale), default Romanian. Recorded item
 * titles/messages keep their creation language; English copy
 * labels Romanian listing content, never machine-translates it.
 */

import { DEMO_CATALOGUE_SLUGS } from '@/lib/demo-detection'
import { fillTemplate, t, type Locale } from '@/lib/i18n'

export const DIGEST_WINDOW_DAYS = 7
/** Bounded read: counts are based on at most this many newest rows. */
export const DIGEST_ROW_BOUND = 200
/** Items listed in the digest body/view; counts still cover all rows. */
export const DIGEST_ITEM_LIMIT = 10
export const DIGEST_KIND = 'weekly_digest'

/** Explicit row shape read from AlertNotification (never inferred). */
export interface DigestNotificationRow {
  id: string
  kind: string
  title: string
  message: string
  propertySlug: string
  readAt: string | null
  createdAt: string
}

export type DigestCategory = 'priceAlerts' | 'savedSearches' | 'account' | 'other'

const DIGEST_CATEGORY_KEYS = {
  priceAlerts: 'digest.categoryPriceAlerts',
  savedSearches: 'digest.categorySavedSearches',
  account: 'digest.categoryAccount',
  other: 'digest.categoryOther',
} as const

/** Category labels in the recipient's locale (Phase 38). */
export function digestCategoryLabels(
  locale: Locale = 'ro',
): Record<DigestCategory, string> {
  return {
    priceAlerts: t(locale, DIGEST_CATEGORY_KEYS.priceAlerts),
    savedSearches: t(locale, DIGEST_CATEGORY_KEYS.savedSearches),
    account: t(locale, DIGEST_CATEGORY_KEYS.account),
    other: t(locale, DIGEST_CATEGORY_KEYS.other),
  }
}

/** Romanian labels (default locale), kept for existing callers/tests. */
export const DIGEST_CATEGORY_LABELS: Record<DigestCategory, string> =
  digestCategoryLabels('ro')

const CATEGORY_BY_KIND: Record<string, DigestCategory> = {
  new_listing: 'priceAlerts',
  new_match: 'priceAlerts',
  price_drop: 'priceAlerts',
  saved_search_new: 'savedSearches',
  saved_search_price_drop: 'savedSearches',
  deal_message: 'account',
  viewing_request: 'account',
}

export interface DigestItem {
  id: string
  kind: string
  category: DigestCategory
  title: string
  message: string
  propertySlug: string
  read: boolean
  createdAt: string
}

export interface WeeklyDigest {
  /** Window start (inclusive), ISO. */
  windowStart: string
  /** Window end / generation time (inclusive), ISO. */
  windowEnd: string
  windowDays: number
  /** Rows handed to the computation (bounded read, see DIGEST_ROW_BOUND). */
  rowsConsidered: number
  /** True when the read hit the bound; older rows may be missing. */
  truncated: boolean
  total: number
  unread: number
  counts: Record<DigestCategory, number>
  /** Newest first, capped at DIGEST_ITEM_LIMIT. */
  items: DigestItem[]
  /** Rows excluded, by reason — stated, never silently dropped. */
  excluded: { outsideWindow: number; digestRows: number; demoListings: number; invalidDate: number }
}

/**
 * Compute the digest from notification rows. Window is
 * [now - 7 days, now]; future-dated rows are outside it. Digest rows
 * themselves and demo-catalogue listings never count toward a digest.
 */
export function computeWeeklyDigest(
  rows: DigestNotificationRow[],
  now: Date = new Date(),
  truncated = false,
): WeeklyDigest {
  const endMs = now.getTime()
  const startMs = endMs - DIGEST_WINDOW_DAYS * 24 * 60 * 60 * 1000
  const counts: Record<DigestCategory, number> = {
    priceAlerts: 0,
    savedSearches: 0,
    account: 0,
    other: 0,
  }
  const excluded = { outsideWindow: 0, digestRows: 0, demoListings: 0, invalidDate: 0 }
  const items: DigestItem[] = []
  let unread = 0

  const sorted = [...rows].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  )
  for (const row of sorted) {
    if (row.kind === DIGEST_KIND) {
      excluded.digestRows += 1
      continue
    }
    const createdMs = Date.parse(row.createdAt)
    if (!Number.isFinite(createdMs)) {
      excluded.invalidDate += 1
      continue
    }
    if (createdMs < startMs || createdMs > endMs) {
      excluded.outsideWindow += 1
      continue
    }
    if ((DEMO_CATALOGUE_SLUGS as readonly string[]).includes(row.propertySlug)) {
      excluded.demoListings += 1
      continue
    }
    const category = CATEGORY_BY_KIND[row.kind] ?? 'other'
    counts[category] += 1
    if (row.readAt == null) unread += 1
    if (items.length < DIGEST_ITEM_LIMIT) {
      items.push({
        id: row.id,
        kind: row.kind,
        category,
        title: row.title,
        message: row.message,
        propertySlug: row.propertySlug,
        read: row.readAt != null,
        createdAt: row.createdAt,
      })
    }
  }

  return {
    windowStart: new Date(startMs).toISOString(),
    windowEnd: now.toISOString(),
    windowDays: DIGEST_WINDOW_DAYS,
    rowsConsidered: rows.length,
    truncated,
    total: counts.priceAlerts + counts.savedSearches + counts.account + counts.other,
    unread,
    counts,
    items,
    excluded,
  }
}

// ─── Once-per-week dedupe ───────────────────────────────────────────────────

/**
 * ISO week key (e.g. "2026-W01") for the Europe/Bucharest calendar date
 * of `now`. One digest email per user per such week, enforced by the
 * UNIQUE dedupeKey below — re-running in the same week cannot duplicate
 * the row or the email.
 */
export function digestWeekKey(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  // ISO week from the Bucharest calendar date, computed in UTC to avoid
  // local-timezone drift.
  const date = new Date(Date.UTC(get('year'), get('month') - 1, get('day')))
  const day = date.getUTCDay() || 7 // Mon=1 … Sun=7
  date.setUTCDate(date.getUTCDate() + 4 - day) // Thursday of this week
  const isoYear = date.getUTCFullYear()
  const yearStart = new Date(Date.UTC(isoYear, 0, 1))
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${isoYear}-W${String(week).padStart(2, '0')}`
}

export function digestDedupeKey(email: string, now: Date = new Date()): string {
  return `${DIGEST_KIND}:${email.trim().toLowerCase()}:${digestWeekKey(now)}`
}

// ─── Send decision ──────────────────────────────────────────────────────────

export type DigestSendDecision =
  | 'send'
  | 'record_skipped_not_configured'
  | 'empty'
  | 'opted_out'
  | 'already_recorded_this_week'

/**
 * Pure send gate. An empty digest is never emailed and never recorded
 * (so a later change in the same week can still be sent). A recorded
 * digest — sent, failed, or skipped-not-configured — blocks a second
 * one that week; that also means no same-week retry after a failure,
 * which the UI states instead of silently re-sending.
 */
export function digestSendDecision(input: {
  total: number
  optedOut: boolean
  alreadyRecorded: boolean
  emailConfigured: boolean
}): DigestSendDecision {
  if (input.optedOut) return 'opted_out'
  if (input.alreadyRecorded) return 'already_recorded_this_week'
  if (input.total <= 0) return 'empty'
  return input.emailConfigured ? 'send' : 'record_skipped_not_configured'
}

// ─── Email copy (RO/EN, facts only) ─────────────────────────────────────────

function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ro-RO', {
    timeZone: 'Europe/Bucharest',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso))
}

export function digestSummaryLine(digest: WeeklyDigest, locale: Locale = 'ro'): string {
  if (digest.total === 0) {
    return fillTemplate(locale, 'digest.summaryEmpty', { days: digest.windowDays })
  }
  const labels = digestCategoryLabels(locale)
  const parts = (Object.keys(digest.counts) as DigestCategory[])
    .filter((category) => digest.counts[category] > 0)
    .map((category) => `${labels[category]}: ${digest.counts[category]}`)
  return fillTemplate(locale, 'digest.summary', {
    total: digest.total,
    days: digest.windowDays,
    parts: parts.join('; '),
    unread: digest.unread,
  })
}

export function digestEmailCopy(
  digest: WeeklyDigest,
  siteUrl: string,
  locale: Locale = 'ro',
): { subject: string; body: string } {
  const base = siteUrl.replace(/\/$/, '')
  const lines = [
    fillTemplate(locale, 'digest.emailIntro', {
      from: formatDate(digest.windowStart, locale),
      to: formatDate(digest.windowEnd, locale),
      days: digest.windowDays,
    }),
    '',
    digestSummaryLine(digest, locale),
    '',
  ]
  for (const item of digest.items) {
    lines.push(`• ${item.title} — ${item.message}`)
    if (item.propertySlug) {
      // English digest links to the English listing page; the listing
      // content itself stays Romanian and is labelled below.
      const path =
        locale === 'en'
          ? `/en/properties/${item.propertySlug}`
          : `/proprietati/${item.propertySlug}`
      lines.push(`  ${base}${path}`)
    }
  }
  if (digest.total > digest.items.length) {
    lines.push(
      '',
      fillTemplate(locale, 'digest.emailMore', {
        count: digest.total - digest.items.length,
      }),
    )
  }
  lines.push('', t(locale, 'digest.emailHonesty'), t(locale, 'digest.emailOptOut'))
  if (locale === 'en') lines.push(t(locale, 'digest.emailContentNote'))
  return {
    subject: fillTemplate(locale, 'digest.emailSubject', { days: digest.windowDays }),
    body: lines.join('\n'),
  }
}
