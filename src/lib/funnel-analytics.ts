/**
 * First-party funnel analytics (Phase 87) — pure logic.
 *
 * Privacy contract, enforced here and guard-tested:
 * - Allowlist only: an event name from FUNNEL_EVENTS and nothing else.
 *   Any extra key (ids, email, phone, query text, URL, user agent…)
 *   rejects the whole payload — PII is refused, not scrubbed-and-kept.
 * - No identifiers, no cookies, no fingerprint: storage is one
 *   aggregate counter per (day, event), so a person cannot be
 *   reconstructed from it and events cannot be joined into a journey.
 * - Consent-gated on the client: emitted only when the visitor chose
 *   "all" (necessary + anonymous statistics) in the consent banner.
 *   "necessary" or no choice = nothing is sent.
 * - Honest denominators: every conversion states its denominator and
 *   the basis (consenting visitors only, demo listings excluded,
 *   aggregate event counts — not unique people). A zero denominator
 *   yields null, never a fabricated 0% or 100%.
 */

export const FUNNEL_EVENTS = [
  'search_performed',
  'listing_viewed',
  'contact_started',
  'viewing_requested',
  'offer_submitted',
] as const

export type FunnelEvent = (typeof FUNNEL_EVENTS)[number]

export const FUNNEL_STEP_LABELS: Record<FunnelEvent, string> = {
  search_performed: 'Căutare în catalog',
  listing_viewed: 'Anunț deschis',
  contact_started: 'Contact început',
  viewing_requested: 'Vizionare solicitată',
  offer_submitted: 'Ofertă trimisă',
}

export const FUNNEL_WINDOW_DAYS = 30

export const FUNNEL_BASIS =
  'Numărători agregate pe zi, numai de la vizitatori care au acceptat statisticile anonime; ' +
  'anunțurile demo sunt excluse; nu sunt persoane unice și pașii nu pot fi legați între ei.'

/** Keys that must never appear; presence rejects the payload outright. */
const FORBIDDEN_KEY = /email|phone|name|user|session|cookie|token|query|search_text|url|referr|agent|ip\b|address|property|listing_id|appointment|deal/i

export function parseFunnelEvent(body: unknown): FunnelEvent | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const record = body as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.length !== 1 || keys[0] !== 'event') return null
  if (keys.some((key) => FORBIDDEN_KEY.test(key))) return null
  const event = record.event
  if (typeof event !== 'string') return null
  if (!(FUNNEL_EVENTS as readonly string[]).includes(event)) return null
  return event as FunnelEvent
}

/** Consent: only the explicit "all" choice enables statistics. */
export function funnelConsentGranted(preference: string | null | undefined): boolean {
  return preference === 'all'
}

/** UTC day bucket; no finer timestamp is ever stored. */
export function funnelDayBucket(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10)
}

export interface FunnelStep {
  event: FunnelEvent
  label: string
  /** Aggregate count in window; null when storage is not available. */
  count: number | null
  /** count / previous step count; null without a real denominator. */
  conversionFromPrevious: number | null
  previousCount: number | null
  /** count / first step count; null without a real denominator. */
  conversionFromFirst: number | null
  firstCount: number | null
}

function ratio(numerator: number | null, denominator: number | null): number | null {
  if (numerator === null || denominator === null || denominator <= 0) return null
  return Math.round((numerator / denominator) * 1000) / 1000
}

/**
 * Build the funnel view from aggregate counts. Counts may exceed the
 * previous step (e.g. a listing opened from a shared link without a
 * search): the ratio is shown as-is (>100% possible) rather than
 * clamped into a prettier lie, and the basis text explains why.
 */
export function summarizeFunnel(
  counts: Partial<Record<FunnelEvent, number | null>>,
): FunnelStep[] {
  const firstEvent = FUNNEL_EVENTS[0] as FunnelEvent
  const firstCount = counts[firstEvent] ?? null
  return FUNNEL_EVENTS.map((event, index) => {
    const count = counts[event] ?? null
    const previousEvent = FUNNEL_EVENTS[index - 1] as FunnelEvent | undefined
    const previousCount = index === 0 || !previousEvent ? null : (counts[previousEvent] ?? null)
    return {
      event,
      label: FUNNEL_STEP_LABELS[event],
      count,
      conversionFromPrevious: index === 0 ? null : ratio(count, previousCount),
      previousCount,
      conversionFromFirst: index === 0 ? null : ratio(count, firstCount),
      firstCount,
    }
  })
}

export function funnelConversionLabel(step: FunnelStep): string {
  if (step.count === null) return 'n=necunoscut (agregatul nu este stocat)'
  if (step.previousCount === null && step.firstCount === null) return `n=${step.count}`
  const parts = [`n=${step.count}`]
  if (step.conversionFromPrevious !== null && step.previousCount !== null) {
    parts.push(
      `${Math.round(step.conversionFromPrevious * 100)}% din pasul anterior (numitor n=${step.previousCount})`,
    )
  } else if (step.previousCount !== null) {
    parts.push('conversie nedefinită (numitor 0)')
  }
  if (step.conversionFromFirst !== null && step.firstCount !== null) {
    parts.push(
      `${Math.round(step.conversionFromFirst * 100)}% din căutări (numitor n=${step.firstCount})`,
    )
  }
  return parts.join(' · ')
}
