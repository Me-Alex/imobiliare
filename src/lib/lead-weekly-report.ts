import {
  firstResponseMs,
  leadResponseState,
  respondedWithinTarget,
  type LeadSlaRow,
} from './lead-sla'

/**
 * Weekly first-response report (Phase 94), over the Phase 5 slice 6
 * recorded stamps (`leads.created_at` / `first_response_at` /
 * `response_due_at`). Routing (Phase 63) and the SLA target already
 * exist; this is the discipline report over their real output.
 *
 * Honesty rules:
 * - Weeks are Monday–Sunday in Europe/Bucharest, bucketed by lead
 *   creation date. The current week is labelled partial.
 * - A weekly median is shown only with at least
 *   MIN_WEEKLY_MEDIAN_SAMPLE recorded responses; below that the counts
 *   (n=) still show and the median is an explicit insufficient state.
 * - Unrecorded leads (worked before recording was activated) are
 *   counted separately and never enter timing, exactly as lead-sla.ts.
 * - Automatic assignment never stamps first_response_at, so it never
 *   counts as a response here either.
 * - The caller states its read bound; this module reports how many
 *   leads it was given and whether that input may be truncated.
 */

export const LEAD_WEEKLY_REPORT_WEEKS = 8
export const MIN_WEEKLY_MEDIAN_SAMPLE = 3
export const LEAD_WEEKLY_TIME_ZONE = 'Europe/Bucharest'

export interface LeadWeeklyRow {
  /** Monday of the week, yyyy-mm-dd in Europe/Bucharest. */
  weekStart: string
  /** Sunday of the week, yyyy-mm-dd. */
  weekEnd: string
  isCurrentWeek: boolean
  leadsCreated: number
  /** Leads with a recorded first response (the median's n=). */
  responded: number
  /** Median first response; null below the sample floor. */
  medianResponseMs: number | null
  medianSufficient: boolean
  withinTargetShare: number | null
  withinTargetSample: number
  unrecorded: number
  /** Created this week and still awaiting a first response. */
  awaitingNow: number
  overdueNow: number
}

export interface LeadWeeklyReport {
  weeks: LeadWeeklyRow[]
  /** Leads handed to the report (caller's bound applies). */
  inputLeads: number
  /** True when the caller's read hit its bound; older weeks may be thin. */
  inputMayBeTruncated: boolean
  /** Any recorded response in the shown weeks at all. */
  hasAnyResponse: boolean
  /**
   * Last complete week vs the one before: median delta in ms, only
   * when both weeks clear the sample floor; otherwise null.
   */
  medianDeltaMs: number | null
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Bucharest calendar date (yyyy-mm-dd parts) for an instant. */
function bucharestDateParts(instant: Date): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: LEAD_WEEKLY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return { y: get('year'), m: get('month'), d: get('day') }
}

/** Monday (as a UTC-midnight date key) of the Bucharest week containing instant. */
function weekStartKey(instant: Date): number {
  const { y, m, d } = bucharestDateParts(instant)
  const dayUtc = Date.UTC(y, m - 1, d)
  const weekday = new Date(dayUtc).getUTCDay() // 0 Sun … 6 Sat
  const mondayOffset = (weekday + 6) % 7
  return dayUtc - mondayOffset * DAY_MS
}

function dateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

function median(sorted: number[]): number | null {
  if (sorted.length === 0) return null
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? null)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
}

export function leadWeeklyReport(
  leads: readonly LeadSlaRow[],
  options: {
    now?: Date
    weeks?: number
    inputMayBeTruncated?: boolean
  } = {},
): LeadWeeklyReport {
  const now = options.now ?? new Date()
  const weekCount = Math.max(1, Math.min(26, options.weeks ?? LEAD_WEEKLY_REPORT_WEEKS))
  const currentWeekStart = weekStartKey(now)
  const firstWeekStart = currentWeekStart - (weekCount - 1) * 7 * DAY_MS

  interface Bucket {
    leadsCreated: number
    responseTimes: number[]
    withinTarget: number
    withinTargetSample: number
    unrecorded: number
    awaitingNow: number
    overdueNow: number
  }
  const buckets = new Map<number, Bucket>()
  for (let i = 0; i < weekCount; i += 1) {
    buckets.set(firstWeekStart + i * 7 * DAY_MS, {
      leadsCreated: 0,
      responseTimes: [],
      withinTarget: 0,
      withinTargetSample: 0,
      unrecorded: 0,
      awaitingNow: 0,
      overdueNow: 0,
    })
  }

  for (const lead of leads) {
    if (!lead.created_at) continue
    const created = new Date(lead.created_at)
    if (Number.isNaN(created.getTime())) continue
    const bucket = buckets.get(weekStartKey(created))
    if (!bucket) continue
    bucket.leadsCreated += 1
    const state = leadResponseState(lead)
    if (state === 'responded') {
      const ms = firstResponseMs(lead)
      if (ms !== null) bucket.responseTimes.push(ms)
      const met = respondedWithinTarget(lead)
      if (met !== null) {
        bucket.withinTargetSample += 1
        if (met) bucket.withinTarget += 1
      }
    } else if (state === 'unrecorded') {
      bucket.unrecorded += 1
    } else if (state === 'awaiting') {
      bucket.awaitingNow += 1
      const dueMs = lead.response_due_at ? Date.parse(lead.response_due_at) : NaN
      if (Number.isFinite(dueMs) && now.getTime() > dueMs) bucket.overdueNow += 1
    }
  }

  const weeks: LeadWeeklyRow[] = [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([start, bucket]) => {
      const sorted = [...bucket.responseTimes].sort((a, b) => a - b)
      const sufficient = sorted.length >= MIN_WEEKLY_MEDIAN_SAMPLE
      return {
        weekStart: dateKey(start),
        weekEnd: dateKey(start + 6 * DAY_MS),
        isCurrentWeek: start === currentWeekStart,
        leadsCreated: bucket.leadsCreated,
        responded: sorted.length,
        medianResponseMs: sufficient ? median(sorted) : null,
        medianSufficient: sufficient,
        withinTargetShare:
          bucket.withinTargetSample > 0
            ? bucket.withinTarget / bucket.withinTargetSample
            : null,
        withinTargetSample: bucket.withinTargetSample,
        unrecorded: bucket.unrecorded,
        awaitingNow: bucket.awaitingNow,
        overdueNow: bucket.overdueNow,
      }
    })

  const completeWeeks = weeks.filter((week) => !week.isCurrentWeek)
  const last = completeWeeks[completeWeeks.length - 1]
  const previous = completeWeeks[completeWeeks.length - 2]
  const medianDeltaMs =
    last?.medianResponseMs != null && previous?.medianResponseMs != null
      ? last.medianResponseMs - previous.medianResponseMs
      : null

  return {
    weeks,
    inputLeads: leads.length,
    inputMayBeTruncated: options.inputMayBeTruncated ?? false,
    hasAnyResponse: weeks.some((week) => week.responded > 0),
    medianDeltaMs,
  }
}
