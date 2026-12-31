/**
 * Abuse/spam quota registry (Phase 97).
 *
 * Single inventory of every checkGlobalRateLimit quota in the API,
 * guard-tested against the route files: changing a max/window/identity
 * in a route without updating this registry fails the test, and a new
 * limited route must be registered here. `identity: 'account'` quotas
 * bucket by the signed-in user id (hashed in the D1 key, never stored
 * raw); `identity: 'ip'` quotas bucket by client IP for public or
 * cost-bearing routes.
 *
 * Gaps found in the Phase 97 inventory and closed here:
 * - agent review creation had NO quota → 5/hour/account.
 * - deal-message / deal-offer notification fan-out had NO quota →
 *   60/hour and 30/hour per account. Honest scope: this bounds the
 *   email/in-app fan-out a sender can trigger; message/offer rows
 *   themselves are inserted directly via Supabase RLS from the
 *   client, so a database-level insert quota would need a trigger
 *   migration — not claimed here (see docs/abuse-quotas.md).
 *
 * Limits are shown honestly: 429 responses carry Retry-After, and
 * quotaExceededMessage states the actual limit and window.
 */

import type { GlobalRateLimitOptions } from './global-rate-limit'

export interface Quota {
  /** Route key passed to checkGlobalRateLimit. */
  route: string
  /** API route file that enforces it. */
  file: string
  max: number
  windowMs: number
  onStoreFailure: 'closed' | 'memory'
  identity: 'account' | 'ip'
  /** What the quota bounds, for docs/UI copy. */
  label: string
}

const MIN = 60_000
const HOUR = 60 * MIN

export const QUOTAS: readonly Quota[] = [
  // Per-account quotas (identity = user id)
  { route: 'contact-reveal', file: 'src/app/api/contact-reveal/route.ts', max: 20, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'afișări de contact' },
  { route: 'listing-report', file: 'src/app/api/listing-reports/route.ts', max: 10, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'raportări de anunțuri' },
  { route: 'listing-report-appeal', file: 'src/app/api/listing-reports/route.ts', max: 10, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'contestații de moderare' },
  { route: 'listing-freshness-confirm', file: 'src/app/api/properties/freshness/route.ts', max: 60, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'confirmări de disponibilitate' },
  { route: 'account-data-export', file: 'src/app/api/account/data-export/route.ts', max: 5, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'exporturi de date' },
  { route: 'account-deletion-request', file: 'src/app/api/account/deletion-request/route.ts', max: 5, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'cereri de ștergere cont' },
  { route: 'agent-api-key-create', file: 'src/app/api/agent-api/keys/route.ts', max: 20, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'chei API create' },
  { route: 'agent-webhook-create', file: 'src/app/api/agent-api/webhooks/route.ts', max: 20, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'webhook-uri create' },
  { route: 'agent-webhook-test', file: 'src/app/api/agent-api/webhooks/[id]/test/route.ts', max: 30, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'ping-uri de test webhook' },
  { route: 'agent-review-create', file: 'src/app/api/agent-reviews/route.ts', max: 5, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'recenzii de agent' },
  { route: 'deal-message-notify', file: 'src/app/api/deals/messages/notify/route.ts', max: 60, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'notificări de mesaje în dosare' },
  { route: 'deal-offer-notify', file: 'src/app/api/deals/offers/notify/route.ts', max: 30, windowMs: HOUR, onStoreFailure: 'memory', identity: 'account', label: 'notificări de oferte în dosare' },
  // Per-IP quotas (public / cost-bearing routes)
  { route: 'ai-chat', file: 'src/app/api/ai-chat/route.ts', max: 10, windowMs: MIN, onStoreFailure: 'closed', identity: 'ip', label: 'mesaje AI' },
  { route: 'ai-listing-description', file: 'src/app/api/ai-listing-description/route.ts', max: 8, windowMs: MIN, onStoreFailure: 'closed', identity: 'ip', label: 'generări AI de descriere' },
  { route: 'valuation', file: 'src/app/api/valuation/route.ts', max: 8, windowMs: MIN, onStoreFailure: 'closed', identity: 'ip', label: 'evaluări' },
  { route: 'geocode', file: 'src/app/api/geocode/route.ts', max: 30, windowMs: MIN, onStoreFailure: 'closed', identity: 'ip', label: 'căutări de adresă' },
  { route: 'commute', file: 'src/app/api/commute/route.ts', max: 20, windowMs: MIN, onStoreFailure: 'closed', identity: 'ip', label: 'calcule de navetă' },
  { route: 'leads-create', file: 'src/app/api/leads/route.ts', max: 30, windowMs: MIN, onStoreFailure: 'memory', identity: 'ip', label: 'solicitări trimise' },
  { route: 'contact', file: 'src/app/api/contact/route.ts', max: 5, windowMs: MIN, onStoreFailure: 'memory', identity: 'ip', label: 'mesaje de contact' },
  { route: 'newsletter', file: 'src/app/api/newsletter/route.ts', max: 3, windowMs: MIN, onStoreFailure: 'memory', identity: 'ip', label: 'abonări newsletter' },
  { route: 'appointments-create', file: 'src/app/api/appointments-v2/route.ts', max: 20, windowMs: MIN, onStoreFailure: 'memory', identity: 'ip', label: 'programări create' },
  { route: 'client-errors', file: 'src/app/api/client-errors/route.ts', max: 10, windowMs: MIN, onStoreFailure: 'memory', identity: 'ip', label: 'rapoarte de eroare client' },
  { route: 'funnel', file: 'src/app/api/funnel/route.ts', max: 60, windowMs: MIN, onStoreFailure: 'memory', identity: 'ip', label: 'evenimente funnel' },
  { route: 'calendar-feed', file: 'src/app/api/calendar-feed/[token]/route.ts', max: 120, windowMs: HOUR, onStoreFailure: 'memory', identity: 'ip', label: 'descărcări feed calendar' },
  { route: 'document-share', file: 'src/app/api/document-share/[token]/route.ts', max: 60, windowMs: HOUR, onStoreFailure: 'memory', identity: 'ip', label: 'accesări document partajat' },
]

export function quotaFor(route: string): Quota {
  const quota = QUOTAS.find((entry) => entry.route === route)
  if (!quota) throw new Error(`Unregistered quota: ${route}`)
  return quota
}

/** checkGlobalRateLimit options for a registered quota. */
export function quotaOptions(
  route: string,
  identity?: string,
): GlobalRateLimitOptions {
  const quota = quotaFor(route)
  return {
    route: quota.route,
    windowMs: quota.windowMs,
    max: quota.max,
    onStoreFailure: quota.onStoreFailure,
    ...(quota.identity === 'account' && identity ? { identity } : {}),
  }
}

/** Human window label: 'o oră' / 'un minut'. */
export function quotaWindowLabel(quota: Quota): string {
  return quota.windowMs >= HOUR ? 'o oră' : 'un minut'
}

/** Honest 429 copy: states the real limit, window and scope. */
export function quotaExceededMessage(route: string): string {
  const quota = quotaFor(route)
  const scope = quota.identity === 'account' ? 'pe cont' : 'de pe această conexiune'
  return `Limită atinsă: cel mult ${quota.max} ${quota.label} ${scope} într-${quotaWindowLabel(quota)}. Încearcă din nou mai târziu.`
}
