/**
 * Lead first-response SLA (Phase 5 slice 6) — pure logic.
 *
 * Canonical store is Supabase `leads`. `first_response_at` is stamped by the
 * database (status leaving NEW, manual assignment, or the explicit
 * `mark_lead_responded` RPC), never by the client, so these derivations can
 * trust it. A lead that left NEW without a stamp was worked before recording
 * was activated (or before the migration): that is "unrecorded", not
 * "awaiting", and it is excluded from response-time statistics rather than
 * counted as instant or late.
 */

export const LEAD_SLA_SETTING_KEY = 'lead_response_target_minutes'
export const LEAD_SLA_DEFAULT_MINUTES = 30
export const LEAD_SLA_MIN_MINUTES = 5
export const LEAD_SLA_MAX_MINUTES = 1440
/** Statistics window shown in CRM/admin, by lead creation date. */
export const LEAD_SLA_STATS_WINDOW_DAYS = 30

const TERMINAL_LEAD_STATUSES = new Set(['WON', 'CLOSED', 'LOST'])

export interface LeadSlaRow {
  status: string
  created_at?: string | null
  first_response_at?: string | null
  response_due_at?: string | null
}

export interface PlatformSettingRow {
  key: string
  value: unknown
}

export type LeadResponseState = 'awaiting' | 'responded' | 'unrecorded' | 'terminal'

function parseTime(value: unknown): number | null {
  if (typeof value !== 'string' || !value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

/** Bounded integer minutes, or null when the input is not a valid target. */
export function validateLeadSlaMinutes(value: unknown): number | null {
  const minutes = typeof value === 'string' ? Number(value) : value
  if (typeof minutes !== 'number' || !Number.isInteger(minutes)) return null
  if (minutes < LEAD_SLA_MIN_MINUTES || minutes > LEAD_SLA_MAX_MINUTES) return null
  return minutes
}

/**
 * Target minutes from a `platform_settings` row. The value is stored as a
 * JSON number; anything missing or out of bounds falls back to the schema
 * default, which is also what new leads got before the setting existed.
 */
export function leadSlaMinutesFromSetting(row: PlatformSettingRow | null | undefined): number {
  if (!row || row.key !== LEAD_SLA_SETTING_KEY) return LEAD_SLA_DEFAULT_MINUTES
  return validateLeadSlaMinutes(row.value) ?? LEAD_SLA_DEFAULT_MINUTES
}

export function leadResponseState(lead: LeadSlaRow): LeadResponseState {
  if (lead.first_response_at) return 'responded'
  if (TERMINAL_LEAD_STATUSES.has(lead.status)) return 'terminal'
  return lead.status === 'NEW' ? 'awaiting' : 'unrecorded'
}

/** Milliseconds from creation to the recorded first response, if both exist. */
export function firstResponseMs(lead: LeadSlaRow): number | null {
  const createdMs = parseTime(lead.created_at)
  const respondedMs = parseTime(lead.first_response_at)
  if (createdMs === null || respondedMs === null) return null
  return Math.max(0, respondedMs - createdMs)
}

/**
 * Whether the recorded response met the lead's own stored target
 * (`response_due_at`, frozen at creation). Null when either timestamp is
 * missing — never guessed from the current setting.
 */
export function respondedWithinTarget(lead: LeadSlaRow): boolean | null {
  const respondedMs = parseTime(lead.first_response_at)
  const dueMs = parseTime(lead.response_due_at)
  if (respondedMs === null || dueMs === null) return null
  return respondedMs <= dueMs
}

export interface LeadSlaStats {
  windowDays: number
  /** Leads created inside the window. */
  leadsInWindow: number
  /** Of those, leads with a recorded first response (the sample size). */
  responded: number
  /** Worked leads without a stamp (pre-activation); excluded from timing. */
  unrecorded: number
  awaiting: number
  overdueNow: number
  medianResponseMs: number | null
  p90ResponseMs: number | null
  /** Share of responded leads (with a stored target) met on time, 0..1. */
  withinTargetShare: number | null
  /** Responded leads that had a stored target to judge against. */
  withinTargetSample: number
}

function percentile(sorted: number[], fraction: number): number | null {
  if (sorted.length === 0) return null
  const index = Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)
  return sorted[Math.max(0, index)] ?? null
}

export function leadSlaStats(
  leads: readonly LeadSlaRow[],
  now: Date = new Date(),
  windowDays: number = LEAD_SLA_STATS_WINDOW_DAYS,
): LeadSlaStats {
  const windowStartMs = now.getTime() - windowDays * 24 * 60 * 60 * 1000
  const inWindow = leads.filter((lead) => {
    const createdMs = parseTime(lead.created_at)
    return createdMs !== null && createdMs >= windowStartMs
  })

  const responseTimes: number[] = []
  let responded = 0
  let unrecorded = 0
  let withinTarget = 0
  let withinTargetSample = 0
  for (const lead of inWindow) {
    const state = leadResponseState(lead)
    if (state === 'responded') {
      responded += 1
      const ms = firstResponseMs(lead)
      if (ms !== null) responseTimes.push(ms)
      const met = respondedWithinTarget(lead)
      if (met !== null) {
        withinTargetSample += 1
        if (met) withinTarget += 1
      }
    } else if (state === 'unrecorded') {
      unrecorded += 1
    }
  }
  responseTimes.sort((a, b) => a - b)

  // Awaiting/overdue are "right now" queue facts, not windowed: an old lead
  // still waiting is still overdue even if it arrived before the window.
  let awaiting = 0
  let overdueNow = 0
  for (const lead of leads) {
    if (leadResponseState(lead) !== 'awaiting') continue
    awaiting += 1
    const dueMs = parseTime(lead.response_due_at)
    if (dueMs !== null && now.getTime() > dueMs) overdueNow += 1
  }

  return {
    windowDays,
    leadsInWindow: inWindow.length,
    responded,
    unrecorded,
    awaiting,
    overdueNow,
    medianResponseMs: percentile(responseTimes, 0.5),
    p90ResponseMs: percentile(responseTimes, 0.9),
    withinTargetShare: withinTargetSample > 0 ? withinTarget / withinTargetSample : null,
    withinTargetSample,
  }
}

interface PostgrestLikeError {
  code?: string | null
  message?: string | null
}

/**
 * True when the slice-6 migration has not been applied yet: the
 * `platform_settings` table or the `mark_lead_responded` RPC is missing.
 * Callers fall back to the pre-slice behaviour and label it, never fake it.
 */
export function isLeadSlaSchemaMissingError(error: PostgrestLikeError | null | undefined): boolean {
  if (!error) return false
  if (error.code === '42P01' || error.code === '42883' || error.code === 'PGRST202' || error.code === 'PGRST205') {
    return true
  }
  const message = (error.message ?? '').toLowerCase()
  return (
    message.includes('platform_settings')
    || message.includes('mark_lead_responded')
  ) && (
    message.includes('does not exist')
    || message.includes('could not find')
    || message.includes('schema cache')
  )
}
