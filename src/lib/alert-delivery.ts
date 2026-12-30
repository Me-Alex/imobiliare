/**
 * Alert delivery matching (Phase 5 slice 3) — pure logic, no I/O.
 *
 * What exists in the data (verified 2026-12-28):
 * - Price alerts are criteria rows in D1 `PriceAlert` (zone / propertyType /
 *   minPrice / maxPrice / minRooms, keyed by account email). They are NOT
 *   per-property watches and carry no currency: the panel labels prices EUR,
 *   so matching only ever applies to EUR listings.
 * - Recorded price changes live in Supabase `property_price_history`
 *   (slice 2 trigger). Until that migration is applied there are no events
 *   and the runner reports that state instead of pretending.
 * - Saved searches are persisted in Supabase (slice 4); the runner matches
 *   them only when a service-role key is configured, otherwise it reports
 *   that state (see alert-runner.ts / shortlist-sync.ts).
 *
 * Matching semantics (decided, documented in PHASE5-SLICE3.md):
 * - `new_listing`: an `initial` history row created after the alert, for a
 *   published listing that matches the criteria. Backfill `initial` rows
 *   are dated at the listing's created_at, so pre-existing listings never
 *   blast alerts retroactively.
 * - `new_match`: a recorded price change after the alert was created that
 *   moves the listing INTO the criteria (it did not match at the old price).
 * - `price_drop`: a recorded decrease (same currency) for a listing that
 *   already matched and still matches — the change the user is waiting for.
 * - Price increases while already matching, currency switches, demo
 *   listings, unpublished listings and changes at/before alert creation
 *   never notify. A target already met at creation does not notify until
 *   the next recorded change (no retroactive digest).
 *
 * Copy locale (Phase 38): recipient's account preference
 * (display_preferences.locale); default Romanian. Listing titles stay
 * Romanian as published and English copy labels that — never
 * machine-translated.
 *
 * Dedup: one notification per (alert, history row) via `dedupeKey`, enforced
 * by a UNIQUE column in the store; the matcher also drops keys already seen.
 * Caps: at most MAX_PER_USER_PER_RUN new notifications per recipient and
 * MAX_PER_RUN overall; the remainder stays un-notified and is picked up by
 * the next run while it is inside the history window.
 */

import { fillTemplate, t, type Locale } from './i18n'

export interface AlertCriteria {
  id: string
  email: string
  userId?: string | null
  zone?: string | null
  propertyType?: string | null
  minPrice?: number | null
  maxPrice?: number | null
  minRooms?: number | null
  active: boolean
  createdAt: string
}

export interface AlertListing {
  id: string
  slug: string
  title: string
  zone?: string | null
  type?: string | null
  rooms?: number | null
  status: string
  /** Demo listings must never trigger a real alert. */
  isDemo?: boolean
}

export interface AlertPriceEvent {
  /** property_price_history row id — the dedup anchor. */
  id: string
  propertyId: string
  oldPrice: number | null
  newPrice: number
  currency: string
  oldCurrency?: string | null
  changedAt: string
  source: 'initial' | 'update' | 'admin' | 'import'
}

export type AlertMatchKind = 'new_listing' | 'new_match' | 'price_drop'

export interface AlertMatch {
  alert: AlertCriteria
  listing: AlertListing
  event: AlertPriceEvent
  kind: AlertMatchKind
  dedupeKey: string
  /** Signed % change for price_drop/new_match; null for new_listing. */
  changePercent: number | null
}

export const ALERT_MAX_PER_USER_PER_RUN = 5
export const ALERT_MAX_PER_RUN = 200
/** History rows considered per run (newest first). */
export const ALERT_HISTORY_WINDOW_ROWS = 1000
/** Only events newer than this are considered; older ones are history. */
export const ALERT_HISTORY_WINDOW_DAYS = 30

/** Alert prices are entered and labelled in EUR in the panel. */
export const ALERT_CURRENCY = 'EUR'

function normalizeText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
}

/** Does the listing match the alert criteria at the given EUR price? */
export function alertMatchesAtPrice(
  alert: AlertCriteria,
  listing: AlertListing,
  price: number,
): boolean {
  if (!Number.isFinite(price) || price <= 0) return false
  if (alert.zone && normalizeText(alert.zone) !== normalizeText(listing.zone)) return false
  if (alert.propertyType && alert.propertyType !== listing.type) return false
  if (alert.minRooms != null && (listing.rooms == null || listing.rooms < alert.minRooms)) {
    return false
  }
  if (alert.minPrice != null && price < alert.minPrice) return false
  if (alert.maxPrice != null && price > alert.maxPrice) return false
  return true
}

export function alertDedupeKey(alertId: string, historyId: string): string {
  return `${alertId}:${historyId}`
}

/**
 * Classify one (alert, listing, event) triple. Returns null when the event
 * must not notify this alert. Pure; all refusal reasons live here so the
 * runner and the tests share exactly one definition.
 */
export function classifyAlertEvent(
  alert: AlertCriteria,
  listing: AlertListing,
  event: AlertPriceEvent,
): AlertMatch | null {
  if (!alert.active) return null
  if (!alert.email?.includes('@')) return null
  if (listing.isDemo) return null
  if (listing.status !== 'PUBLISHED') return null
  if (event.propertyId !== listing.id) return null
  // Criteria prices are EUR; never compare across currencies.
  if (event.currency !== ALERT_CURRENCY) return null
  // No retroactive notifications for changes before the alert existed.
  const alertCreated = Date.parse(alert.createdAt)
  const changed = Date.parse(event.changedAt)
  if (!Number.isFinite(alertCreated) || !Number.isFinite(changed)) return null
  if (changed <= alertCreated) return null

  const matchesNow = alertMatchesAtPrice(alert, listing, event.newPrice)
  if (!matchesNow) return null

  const base = {
    alert,
    listing,
    event,
    dedupeKey: alertDedupeKey(alert.id, event.id),
  }

  if (event.source === 'initial' || event.oldPrice == null) {
    return { ...base, kind: 'new_listing', changePercent: null }
  }

  // A currency switch has no meaningful old price in EUR — refuse.
  if (event.oldCurrency && event.oldCurrency !== event.currency) return null
  if (!(event.oldPrice > 0)) return null

  const matchedBefore = alertMatchesAtPrice(alert, listing, event.oldPrice)
  const changePercent = ((event.newPrice - event.oldPrice) / event.oldPrice) * 100

  if (!matchedBefore) {
    return { ...base, kind: 'new_match', changePercent }
  }
  if (event.newPrice < event.oldPrice) {
    return { ...base, kind: 'price_drop', changePercent }
  }
  return null
}

export interface AlertMatchPlan {
  matches: AlertMatch[]
  /** Matches dropped because the dedupe key already has a notification. */
  alreadyNotified: number
  /** Matches deferred by the per-user / global caps (next run retries). */
  deferredByCap: number
}

/**
 * Plan one runner pass: classify every alert × event, drop already-notified
 * dedupe keys, then apply caps. Newest events first so caps keep the most
 * relevant notifications; deferred matches are NOT marked notified.
 */
export function planAlertMatches(input: {
  alerts: AlertCriteria[]
  listingsById: ReadonlyMap<string, AlertListing>
  events: AlertPriceEvent[]
  existingDedupeKeys: ReadonlySet<string>
  maxPerUser?: number
  maxTotal?: number
}): AlertMatchPlan {
  const maxPerUser = input.maxPerUser ?? ALERT_MAX_PER_USER_PER_RUN
  const maxTotal = input.maxTotal ?? ALERT_MAX_PER_RUN
  const events = [...input.events].sort(
    (a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt),
  )

  const matches: AlertMatch[] = []
  const perUser = new Map<string, number>()
  let alreadyNotified = 0
  let deferredByCap = 0

  for (const event of events) {
    const listing = input.listingsById.get(event.propertyId)
    if (!listing) continue
    for (const alert of input.alerts) {
      const match = classifyAlertEvent(alert, listing, event)
      if (!match) continue
      if (input.existingDedupeKeys.has(match.dedupeKey)) {
        alreadyNotified += 1
        continue
      }
      const recipient = alert.email.toLowerCase()
      if (matches.length >= maxTotal || (perUser.get(recipient) ?? 0) >= maxPerUser) {
        deferredByCap += 1
        continue
      }
      perUser.set(recipient, (perUser.get(recipient) ?? 0) + 1)
      matches.push(match)
    }
  }

  return { matches, alreadyNotified, deferredByCap }
}

// ─── Email configuration state ──────────────────────────────────────────────

export type EmailDeliveryState =
  | { configured: true; provider: 'resend' }
  | { configured: false; reason: 'missing_api_key' | 'missing_from_address' }

/**
 * Email is configured only when BOTH the provider key and a verified sender
 * address are present. The previous behaviour silently fell back to a
 * hardcoded sender domain and console logging; neither is delivery.
 * Names only — this never returns secret values, so it is safe for UI/API.
 */
export function emailDeliveryState(
  env: Record<string, string | undefined>,
): EmailDeliveryState {
  if (!env.RESEND_API_KEY?.trim()) return { configured: false, reason: 'missing_api_key' }
  if (!env.NOTIFICATION_FROM_EMAIL?.trim()) {
    return { configured: false, reason: 'missing_from_address' }
  }
  return { configured: true, provider: 'resend' }
}

// ─── Runner secret comparison ───────────────────────────────────────────────

/**
 * Constant-time string comparison for the runner shared secret. Length is
 * not secret-dependent in a useful way here; content comparison never
 * short-circuits. Empty expected secret never matches (fail closed).
 */
export function secretMatches(provided: string | null | undefined, expected: string | undefined): boolean {
  if (!expected || !provided) return false
  const a = new TextEncoder().encode(provided)
  const b = new TextEncoder().encode(expected)
  let diff = a.length ^ b.length
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  }
  return diff === 0
}

// ─── Notification copy (RO/EN, facts only) ──────────────────────────────────


function formatEur(value: number, locale: Locale): string {
  return `${Math.round(value).toLocaleString(locale === 'en' ? 'en-GB' : 'ro-RO')} €`
}

export function alertNotificationCopy(
  match: AlertMatch,
  locale: Locale = 'ro',
): { title: string; message: string } {
  const { listing, event, kind } = match
  const zone = listing.zone ? ` (${listing.zone})` : ''
  const note = locale === 'en' ? ` ${t(locale, 'alerts.listingTitleNote')}` : ''
  if (kind === 'new_listing') {
    return {
      title: t(locale, 'alerts.newListingTitle'),
      message:
        fillTemplate(locale, 'alerts.newListingMessage', {
          title: listing.title,
          zone,
          price: formatEur(event.newPrice, locale),
        }) + note,
    }
  }
  if (kind === 'price_drop' && event.oldPrice != null) {
    const percent =
      match.changePercent != null
        ? ` (${Math.abs(match.changePercent)
            .toFixed(1)
            .replace('.', locale === 'en' ? '.' : ',')}%)`
        : ''
    return {
      title: t(locale, 'alerts.priceDropTitle'),
      message:
        fillTemplate(locale, 'alerts.priceDropMessage', {
          title: listing.title,
          zone,
          oldPrice: formatEur(event.oldPrice, locale),
          newPrice: formatEur(event.newPrice, locale),
          percent,
        }) + note,
    }
  }
  return {
    title: t(locale, 'alerts.newMatchTitle'),
    message:
      fillTemplate(locale, 'alerts.newMatchMessage', {
        title: listing.title,
        zone,
        price: formatEur(event.newPrice, locale),
      }) + note,
  }
}
