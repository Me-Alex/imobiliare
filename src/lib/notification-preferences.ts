/**
 * Notification preferences (Phase 7 slice 8; Phase 37 matrix).
 *
 * Every toggle maps to a verified sender — no toggle without one:
 * - priceAlerts       → alert runner, kind price_drop
 * - newProperties     → alert runner, kinds new_listing / new_match
 * - savedSearchAlerts → alert runner saved-search matching,
 *                       kinds saved_search_new / saved_search_price_drop
 *                       (Phase 37: previously governed by newProperties,
 *                       and saved_search_price_drop was misrouted there;
 *                       legacy fallback below preserves old opt-outs)
 * - viewingUpdates    → viewing-request fan-out to agents
 *                       (kind viewing_request; NOT client confirmations —
 *                       no such sender exists, copy says so)
 * - dealMessages      → deal-message fan-out (kind deal_message)
 * - dealOffers        → offer-change fan-out (kind deal_offer)
 * - weeklyDigest      → on-visit digest, user-requested email send
 *                       (no automatic weekly schedule exists)
 * (Newsletter / special-offers toggles were removed in Phase 7: no
 * such sender. Push/SMS have no sender either, so the matrix has no
 * push/SMS column.)
 *
 * Matrix shape (Phase 37): category × {notificări, email}. The
 * category toggle is the stored base key; turning it off suppresses
 * the in-app row AND the email (previous behaviour). The email column
 * is `${key}Email`; turning only it off keeps the in-app row with
 * emailStatus 'SKIPPED_OPTED_OUT'. Email-only (in-app off, email on)
 * is deliberately not offered: the in-app row is the dedupe record,
 * so email without it would re-send on every runner pass.
 * weeklyDigest has no email column: the digest IS the email, and its
 * in-app row is the send receipt.
 *
 * Senders run server-side across users, but profiles RLS is own/admin
 * only, so cross-user checks go through the security-definer RPC
 * `notification_opted_out(email, key)`. Its whitelist is extended to
 * the Phase 37 keys by migration 20261230030000 (17th in queue).
 * Pre-migration grace: a missing RPC or a key outside the old
 * whitelist means "not opted out" — exactly the previous behaviour
 * (deal categories always notified), never a silent suppression.
 * savedSearchAlerts needs no RPC: the saved-search runner already
 * reads profiles via the service role. weeklyDigest is read from the
 * caller's own profile row under RLS (user-requested send).
 *
 * Locale (Phase 38): account-stored in
 * `profiles.display_preferences.locale`. Saved-search/digest senders
 * read it directly (service role / own row); the price-alert sender
 * is cross-user without a service role, so it goes through the
 * security-definer RPC `notification_locale(email)` (migration
 * 20261230040000, 18th in queue). Pre-migration grace: a missing RPC
 * means Romanian — exactly the previous behaviour.
 */

import { normalizeLocale, type Locale } from './i18n'

export type NotificationPreferenceKey =
  | 'newProperties'
  | 'priceAlerts'
  | 'savedSearchAlerts'
  | 'viewingUpdates'
  | 'dealMessages'
  | 'dealOffers'
  | 'weeklyDigest'

export const NOTIFICATION_PREFERENCE_KEYS: readonly NotificationPreferenceKey[] = [
  'priceAlerts',
  'newProperties',
  'savedSearchAlerts',
  'viewingUpdates',
  'dealMessages',
  'dealOffers',
  'weeklyDigest',
]

export interface NotificationPreferenceRow {
  key: NotificationPreferenceKey
  label: string
  /** English label (Phase 38); parity-tested against the Romanian row. */
  labelEn: string
  /** What actually sends, stated plainly. */
  description: string
  /** English description (Phase 38), same honesty constraints. */
  descriptionEn: string
  /** False only for weeklyDigest (see header). */
  emailColumn: boolean
  /** True when enforcement needs migration 20261230030000 applied. */
  requiresMigration: boolean
}

/** Single source for the profile matrix UI and its tests. */
export const NOTIFICATION_PREFERENCE_ROWS: readonly NotificationPreferenceRow[] = [
  {
    key: 'priceAlerts',
    label: 'Schimbări de preț',
    description: 'Scăderi de preț pentru alertele tale de preț active.',
    labelEn: 'Price changes',
    descriptionEn: 'Price drops for your active price alerts.',
    emailColumn: true,
    requiresMigration: false,
  },
  {
    key: 'newProperties',
    label: 'Proprietăți noi',
    description: 'Anunțuri noi care se potrivesc alertelor tale de preț.',
    labelEn: 'New properties',
    descriptionEn: 'New listings matching your price alerts.',
    emailColumn: true,
    requiresMigration: false,
  },
  {
    key: 'savedSearchAlerts',
    label: 'Căutări salvate',
    description: 'Anunțuri noi sau scăderi de preț care se potrivesc căutărilor tale salvate.',
    labelEn: 'Saved searches',
    descriptionEn: 'New listings or price drops matching your saved searches.',
    emailColumn: true,
    requiresMigration: false,
  },
  {
    key: 'viewingUpdates',
    label: 'Cereri de vizionare (agenți)',
    description: 'Cereri noi de vizionare primite ca agent. Confirmările către clienți nu sunt trimise automat.',
    labelEn: 'Viewing requests (agents)',
    descriptionEn: 'New viewing requests received as an agent. Client confirmations are not sent automatically.',
    emailColumn: true,
    requiresMigration: false,
  },
  {
    key: 'dealMessages',
    label: 'Mesaje în dosare',
    description: 'Mesaje noi de la ceilalți participanți în dosarele tale de tranzacție.',
    labelEn: 'Deal-room messages',
    descriptionEn: 'New messages from the other participants in your transaction files.',
    emailColumn: true,
    requiresMigration: true,
  },
  {
    key: 'dealOffers',
    label: 'Oferte în dosare',
    description: 'Oferte noi și decizii asupra ofertelor în dosarele tale de tranzacție.',
    labelEn: 'Deal-room offers',
    descriptionEn: 'New offers and offer decisions in your transaction files.',
    emailColumn: true,
    requiresMigration: true,
  },
  {
    key: 'weeklyDigest',
    label: 'Rezumatul ultimelor 7 zile',
    description: 'Generat la vizită din notificările tale înregistrate; îl poți cere pe email din panoul de notificări, cel mult o dată pe săptămână. Trimiterea automată săptămânală nu este încă programată.',
    labelEn: 'Your last 7 days digest',
    descriptionEn: 'Generated on visit from your recorded notifications; you can request it by email from the notifications panel, at most once a week. The automatic weekly send is not scheduled yet.',
    emailColumn: false,
    requiresMigration: false,
  },
]

/** Stored key for the email column of a category. */
export function emailPreferenceKey(key: NotificationPreferenceKey): string {
  return `${key}Email`
}

/** Which toggle governs an alert/saved-search match kind. */
export function preferenceKeyForMatchKind(
  kind: string,
): NotificationPreferenceKey {
  if (kind === 'price_drop') return 'priceAlerts'
  if (kind === 'saved_search_new' || kind === 'saved_search_price_drop') {
    return 'savedSearchAlerts'
  }
  return 'newProperties'
}

/** Which toggle governs a stored notification kind, if any. */
export function preferenceKeyForNotificationKind(
  kind: string,
): NotificationPreferenceKey | null {
  switch (kind) {
    case 'price_drop':
      return 'priceAlerts'
    case 'new_listing':
    case 'new_match':
      return 'newProperties'
    case 'saved_search_new':
    case 'saved_search_price_drop':
      return 'savedSearchAlerts'
    case 'viewing_request':
      return 'viewingUpdates'
    case 'deal_message':
      return 'dealMessages'
    case 'deal_offer':
      return 'dealOffers'
    case 'weekly_digest':
      return 'weeklyDigest'
    default:
      return null
  }
}

function rawPreference(preferences: unknown, key: string): boolean | undefined {
  if (!preferences || typeof preferences !== 'object') return undefined
  const value = (preferences as Record<string, unknown>)[key]
  return typeof value === 'boolean' ? value : undefined
}

/**
 * Pure category check over a stored preferences object. Default is
 * opted in; only explicit false opts out. Legacy: before Phase 37
 * saved-search matches were governed by newProperties, so an absent
 * savedSearchAlerts inherits a newProperties opt-out until the user
 * sets the new toggle explicitly (either way).
 */
export function isOptedOut(
  preferences: unknown,
  key: NotificationPreferenceKey,
): boolean {
  const value = rawPreference(preferences, key)
  if (value !== undefined) return value === false
  if (key === 'savedSearchAlerts') {
    return rawPreference(preferences, 'newProperties') === false
  }
  return false
}

/**
 * Pure email-column check: email is off when the category is off or
 * the `${key}Email` toggle is explicitly false.
 */
export function isEmailColumnOptedOut(
  preferences: unknown,
  key: NotificationPreferenceKey,
): boolean {
  if (isOptedOut(preferences, key)) return true
  return rawPreference(preferences, emailPreferenceKey(key)) === false
}

export interface ResolvedPreferenceRow {
  key: NotificationPreferenceKey
  enabled: boolean
  /** Null when the row has no email column (weeklyDigest). */
  emailEnabled: boolean | null
}

/** Resolve stored preferences into matrix state for the profile UI. */
export function resolvePreferenceMatrix(
  preferences: unknown,
): ResolvedPreferenceRow[] {
  return NOTIFICATION_PREFERENCE_ROWS.map((row) => ({
    key: row.key,
    enabled: !isOptedOut(preferences, row.key),
    emailEnabled: row.emailColumn
      ? !isEmailColumnOptedOut(preferences, row.key)
      : null,
  }))
}

/**
 * Apply one matrix change to a stored preferences object, returning a
 * new object. Writes explicit booleans for both keys so legacy
 * fallbacks stop applying once the user has chosen. Turning the
 * category back on does not silently re-enable a disabled email
 * column.
 */
export function applyPreferenceChange(
  preferences: Record<string, boolean>,
  key: NotificationPreferenceKey,
  change: { enabled?: boolean; emailEnabled?: boolean },
): Record<string, boolean> {
  const next = { ...preferences }
  const resolved = resolvePreferenceMatrix(preferences).find(
    (row) => row.key === key,
  )
  const enabled = change.enabled ?? resolved?.enabled ?? true
  next[key] = enabled
  const row = NOTIFICATION_PREFERENCE_ROWS.find((item) => item.key === key)
  if (row?.emailColumn) {
    const emailEnabled =
      change.emailEnabled ?? resolved?.emailEnabled ?? true
    next[emailPreferenceKey(key)] = emailEnabled
  }
  return next
}

interface RpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
}

/**
 * Server-side opt-out check by recipient email. `key` is a category
 * key or its email-column key. Any RPC failure (including the
 * pre-migration missing-function / non-whitelisted-key result)
 * returns false: grace preserves prior delivery behaviour rather
 * than guessing.
 */
export async function isEmailOptedOut(
  client: RpcClient,
  email: string,
  key: NotificationPreferenceKey | string,
): Promise<boolean> {
  try {
    const { data, error } = await client.rpc('notification_opted_out', {
      p_email: email.toLowerCase(),
      p_key: key,
    })
    if (error) return false
    return data === true
  } catch {
    return false
  }
}

/**
 * Server-side locale lookup by recipient email for cross-user senders
 * without a service role (price alerts). Any RPC failure — including
 * the pre-migration missing function — returns 'ro': grace preserves
 * prior delivery language rather than guessing. Only an explicit
 * stored 'en' opts into English.
 */
export async function fetchNotificationLocale(
  client: RpcClient,
  email: string,
): Promise<Locale> {
  try {
    const { data, error } = await client.rpc('notification_locale', {
      p_email: email.toLowerCase(),
    })
    if (error) return 'ro'
    return normalizeLocale(data)
  } catch {
    return 'ro'
  }
}
