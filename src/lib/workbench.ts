import {
  firstResponseMs,
  leadResponseState,
  LEAD_SLA_DEFAULT_MINUTES,
  type LeadResponseState,
} from '@/lib/lead-sla'
import { deriveTrustChecklist, daysOnMarket } from '@/lib/listing-trust'
import { recentPriceCut } from '@/lib/price-history'
import { trustFieldsFromSupabaseRow } from '@/lib/trust-fields'
import type { Property } from '@/lib/types'
import type { CrmLead, PropertyMetric, WorkspaceProperty } from '@/lib/transaction-workspace'

/**
 * Owner/agent workbench derivations (Phase 3 slice 6).
 *
 * Everything here is computed from records the platform actually stores:
 * property fields, `property_daily_metrics` counters (view RPC + triggers
 * on favorites/leads/appointments), appointment feedback, and lead
 * timestamps. Nothing is estimated silently: stale and SLA rules are
 * named constants shown in the UI, and the lead response target comes
 * from `leads.response_due_at`, frozen at creation from the configurable
 * platform setting (default 30 minutes, Phase 5 slice 6).
 */

/** A published listing is stale after this many days without inquiries/viewings. */
export const STALE_AFTER_DAYS = 30
/** Default first-response target; the live value is the platform setting. */
export const LEAD_RESPONSE_TARGET_MINUTES = LEAD_SLA_DEFAULT_MINUTES

const DAY_MS = 24 * 60 * 60 * 1000

function parseTime(value: unknown): number | null {
  if (typeof value !== 'string' || !value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

function wholeDaysBetween(fromMs: number, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - fromMs) / DAY_MS))
}

/* ------------------------------------------------------------------ */
/* Trust completeness (slice 3 checklist, unscored)                    */
/* ------------------------------------------------------------------ */

export interface TrustCompleteness {
  /** Items declared or verified by the publisher. */
  complete: number
  total: number
  missingLabels: string[]
}

/**
 * How much of the buyer-facing trust checklist (slice 3) this listing
 * answers, now computed from the real declared fields (Phase 5). Kept as
 * its own line next to the quality score rather than folded into it, so
 * the rubric stays comparable with earlier listings.
 */
export function trustCompleteness(property: WorkspaceProperty): TrustCompleteness {
  const asProperty = {
    id: property.id,
    title: property.title,
    slug: property.slug ?? '',
    description: property.description ?? '',
    type: property.type ?? '',
    transaction: property.transaction_type ?? '',
    price: Number(property.price) || 0,
    currency: property.currency ?? 'EUR',
    areaSqm: Number(property.area_sqm) || 0,
    rooms: property.rooms ?? 0,
    bathrooms: property.bathrooms ?? 0,
    floor: null,
    yearBuilt: property.year_built ? Number(property.year_built) : null,
    address: property.address ?? '',
    zone: property.zone ?? '',
    sector: property.sector ?? null,
    city: property.city ?? '',
    lat: property.lat === null || property.lat === undefined ? null : Number(property.lat),
    lng: property.lng === null || property.lng === undefined ? null : Number(property.lng),
    status: property.status ?? '',
    featured: false,
    coverUrl: property.cover_image_url ?? null,
    galleryUrls: JSON.stringify(property.gallery_urls ?? []),
    pricePerSqm: null,
    ...trustFieldsFromSupabaseRow(property as unknown as Record<string, unknown>),
    createdAt: property.created_at ?? '',
    updatedAt: property.updated_at ?? '',
  } satisfies Property
  // Phase 31: the project item is excluded from completeness — most
  // homes are not in a named project, so its absence is not a
  // transparency gap to chase in the workbench.
  const items = deriveTrustChecklist(asProperty).filter((item) => item.key !== 'proiect')
  const missing = items.filter((item) => item.status === 'necompletat')
  return {
    complete: items.length - missing.length,
    total: items.length,
    missingLabels: missing.map((item) => item.label),
  }
}

/* ------------------------------------------------------------------ */
/* Stale listings                                                      */
/* ------------------------------------------------------------------ */

export interface ListingActivity {
  views: number
  favorites: number
  inquiries: number
  viewings: number
  /** Days of metric rows actually present in the loaded window. */
  metricDays: number
}

export function sumListingActivity(metrics: PropertyMetric[]): ListingActivity {
  return metrics.reduce<ListingActivity>(
    (totals, item) => ({
      views: totals.views + (item.views || 0),
      favorites: totals.favorites + (item.favorites || 0),
      inquiries: totals.inquiries + (item.inquiries || 0),
      viewings: totals.viewings + (item.viewings || 0),
      metricDays: totals.metricDays + 1,
    }),
    { views: 0, favorites: 0, inquiries: 0, viewings: 0, metricDays: 0 },
  )
}

export interface StaleAssessment {
  isStale: boolean
  daysOnMarket: number | null
  daysSinceUpdate: number | null
  /** Inquiries + viewings in the loaded 30-day metric window. */
  demandSignals: number
  /** Sort key: older and quieter first. */
  severity: number
  reasons: string[]
}

/**
 * Stale = published, on the market at least STALE_AFTER_DAYS, and no
 * inquiry or viewing recorded in the last 30 days of metrics. Drafts
 * and closed listings are never stale — they need a different action.
 * A listing with no created_at cannot be aged, so it is not flagged.
 */
export function assessStaleListing(
  property: WorkspaceProperty,
  activity: ListingActivity,
  now: Date = new Date(),
): StaleAssessment {
  const age = property.created_at ? daysOnMarket(property.created_at, now) : null
  const updatedMs = parseTime(property.updated_at)
  const daysSinceUpdate = updatedMs === null ? null : wholeDaysBetween(updatedMs, now)
  const demandSignals = activity.inquiries + activity.viewings
  const isStale =
    property.status === 'PUBLISHED' &&
    age !== null &&
    age >= STALE_AFTER_DAYS &&
    demandSignals === 0

  const reasons: string[] = []
  if (isStale && age !== null) {
    reasons.push(`${age} zile pe piață fără cereri sau vizionări în ultimele 30 de zile`)
    if (activity.views === 0) reasons.push('nicio vizualizare înregistrată în ultimele 30 de zile')
    if (daysSinceUpdate !== null && daysSinceUpdate >= STALE_AFTER_DAYS) {
      reasons.push(`anunțul nu a fost actualizat de ${daysSinceUpdate} zile`)
    }
    // Recorded price history (Phase 5 slice 2): a recent cut that still
    // produced no demand is noted, so the advice is not just "reduce".
    const cut = recentPriceCut(
      {
        priceLastChangeAt: property.price_last_change_at ?? undefined,
        previousPrice: property.previous_price ?? undefined,
        previousCurrency: property.previous_currency ?? undefined,
        priceChangePercent: property.price_change_percent ?? undefined,
      },
      now,
      STALE_AFTER_DAYS,
    )
    if (cut) {
      const percent = Math.abs(cut.percent).toLocaleString('ro-RO', {
        maximumFractionDigits: 1,
      })
      reasons.push(
        cut.daysAgo === 0
          ? `preț redus azi cu ${percent}% (înregistrat), încă fără cereri`
          : `preț redus acum ${cut.daysAgo} ${cut.daysAgo === 1 ? 'zi' : 'zile'} cu ${percent}% (înregistrat), încă fără cereri`,
      )
    }
  }

  return {
    isStale,
    daysOnMarket: age,
    daysSinceUpdate,
    demandSignals,
    severity: isStale && age !== null ? age * (activity.views === 0 ? 2 : 1) : 0,
    reasons,
  }
}

export interface StaleQueueItem {
  property: WorkspaceProperty
  assessment: StaleAssessment
  activity: ListingActivity
}

/** Stale published listings, most severe first. */
export function buildStaleQueue(
  properties: WorkspaceProperty[],
  metrics: PropertyMetric[],
  now: Date = new Date(),
): StaleQueueItem[] {
  return properties
    .map((property) => {
      const activity = sumListingActivity(metrics.filter((item) => item.property_id === property.id))
      return { property, activity, assessment: assessStaleListing(property, activity, now) }
    })
    .filter((item) => item.assessment.isStale)
    .sort((a, b) => b.assessment.severity - a.assessment.severity)
}

/* ------------------------------------------------------------------ */
/* Viewing feedback                                                    */
/* ------------------------------------------------------------------ */

export interface FeedbackSummary {
  /** Appointments carrying rating, comment, or a proceed decision. */
  responses: number
  ratedCount: number
  averageRating: number | null
  wouldProceed: number
  wouldNotProceed: number
  undecided: number
  /** Verbatim comments, newest first, with the viewing date when known. */
  comments: { text: string; at: string | null; rating: number | null }[]
}

/**
 * Aggregates only structured feedback fields. Free-text comments are
 * shown verbatim — no theme extraction is invented over them.
 */
export function summarizeFeedback(appointments: Array<Record<string, unknown>>): FeedbackSummary {
  const rows = appointments.filter(
    (item) =>
      (typeof item.rating === 'number' && item.rating > 0) ||
      (typeof item.feedback === 'string' && item.feedback.trim().length > 0) ||
      typeof item.would_proceed === 'boolean',
  )
  const rated = rows.filter((item) => typeof item.rating === 'number' && item.rating > 0)
  const comments = rows
    .filter((item) => typeof item.feedback === 'string' && item.feedback.trim().length > 0)
    .map((item) => ({
      text: String(item.feedback).trim(),
      at: typeof item.start_at === 'string' ? item.start_at : typeof item.requested_at === 'string' ? item.requested_at : null,
      rating: typeof item.rating === 'number' && item.rating > 0 ? item.rating : null,
    }))
    .sort((a, b) => (parseTime(b.at) ?? 0) - (parseTime(a.at) ?? 0))

  return {
    responses: rows.length,
    ratedCount: rated.length,
    averageRating: rated.length
      ? rated.reduce((sum, item) => sum + Number(item.rating), 0) / rated.length
      : null,
    wouldProceed: rows.filter((item) => item.would_proceed === true).length,
    wouldNotProceed: rows.filter((item) => item.would_proceed === false).length,
    undecided: rows.filter((item) => typeof item.would_proceed !== 'boolean').length,
    comments,
  }
}

/* ------------------------------------------------------------------ */
/* Lead response SLA                                                   */
/* ------------------------------------------------------------------ */

const TERMINAL_LEAD_STATUSES = new Set(['WON', 'CLOSED', 'LOST'])

export interface LeadSla {
  /** awaiting | responded | unrecorded (worked pre-activation) | terminal. */
  responseState: LeadResponseState
  /** No first response recorded and the lead is still in NEW. */
  awaitingFirstResponse: boolean
  /** Recorded creation→first-response duration, when both stamps exist. */
  firstResponseMs: number | null
  /** Milliseconds since the request arrived (awaiting leads only). */
  waitingMs: number | null
  dueAt: string | null
  /** True when the response target has passed without a first response. */
  overdue: boolean
  /** Milliseconds past the target (overdue leads only). */
  overdueMs: number | null
}

/**
 * `first_response_at` is stamped by the database (stage change, manual
 * assignment, or the explicit "Am răspuns" action — never automatic
 * assignment). A worked lead without a stamp predates recording and is
 * "unrecorded", not awaiting. The target is the stored `response_due_at`;
 * legacy rows without one fall back to created_at + the default target.
 */
export function leadSla(lead: CrmLead, now: Date = new Date()): LeadSla {
  const createdMs = parseTime(lead.created_at)
  const responseState = leadResponseState(lead)
  const awaiting = responseState === 'awaiting'
  const dueMs =
    parseTime(lead.response_due_at) ??
    (createdMs === null ? null : createdMs + LEAD_RESPONSE_TARGET_MINUTES * 60 * 1000)
  const overdue = awaiting && dueMs !== null && now.getTime() > dueMs
  return {
    responseState,
    awaitingFirstResponse: awaiting,
    firstResponseMs: firstResponseMs(lead),
    waitingMs: awaiting && createdMs !== null ? Math.max(0, now.getTime() - createdMs) : null,
    dueAt: dueMs === null ? null : new Date(dueMs).toISOString(),
    overdue,
    overdueMs: overdue && dueMs !== null ? now.getTime() - dueMs : null,
  }
}

/**
 * SLA queue order: overdue first (longest overdue first), then awaiting
 * within target (longest waiting first), then everything else newest
 * first. Terminal leads sink to the end.
 */
export function sortLeadsBySla(leads: CrmLead[], now: Date = new Date()): CrmLead[] {
  const rank = (lead: CrmLead) => {
    const sla = leadSla(lead, now)
    if (sla.overdue) return { group: 0, key: -(sla.overdueMs ?? 0) }
    if (sla.awaitingFirstResponse) return { group: 1, key: -(sla.waitingMs ?? 0) }
    if (TERMINAL_LEAD_STATUSES.has(lead.status)) return { group: 3, key: -(parseTime(lead.created_at) ?? 0) }
    return { group: 2, key: -(parseTime(lead.created_at) ?? 0) }
  }
  return [...leads].sort((a, b) => {
    const ra = rank(a)
    const rb = rank(b)
    return ra.group - rb.group || ra.key - rb.key
  })
}

export interface LeadSlaSummary {
  awaiting: number
  overdue: number
  oldestWaitingMs: number | null
}

export function summarizeLeadSla(leads: CrmLead[], now: Date = new Date()): LeadSlaSummary {
  const states = leads.map((lead) => leadSla(lead, now))
  const waiting = states
    .map((state) => state.waitingMs)
    .filter((value): value is number => value !== null)
  return {
    awaiting: states.filter((state) => state.awaitingFirstResponse).length,
    overdue: states.filter((state) => state.overdue).length,
    oldestWaitingMs: waiting.length ? Math.max(...waiting) : null,
  }
}

/** "12 min", "3 h 20 min", "2 zile 4 h" — for waiting/overdue durations. */
export function formatWaiting(ms: number): string {
  const minutes = Math.floor(ms / 60000)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`
  const days = Math.floor(hours / 24)
  return hours % 24 ? `${days} ${days === 1 ? 'zi' : 'zile'} ${hours % 24} h` : `${days} ${days === 1 ? 'zi' : 'zile'}`
}
