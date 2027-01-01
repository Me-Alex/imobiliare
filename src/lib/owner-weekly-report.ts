import type { PropertyMetric } from './transaction-workspace-core'
import type { ListingFeedbackAggregate } from './viewing-feedback'
import { FEEDBACK_AGGREGATE_FLOOR } from './viewing-feedback'

/**
 * Owner weekly report (Phase 113).
 *
 * Inventory: the owner dashboard already showed 30-day totals, price
 * position (n= comparables) and feedback aggregates, but no single
 * "this week" summary an owner could keep or send to themselves, and
 * the only weekly digest in the codebase is the account notification
 * digest — not per-listing performance.
 *
 * This report is computed ON VISIT from rows the dashboard already
 * loaded under the caller's RLS (daily metrics, appointments,
 * comparables analysis, feedback aggregate). There is no scheduler:
 * nothing is generated or sent weekly by HQS. The owner may copy the
 * text or open their own mail client addressed to themselves
 * (mailto:) and press send themselves — the UI must say exactly that.
 *
 * Honesty rules:
 * - Window is the last 7 UTC days (today included) vs the previous 7;
 *   both bounds are printed. Metrics rows only exist from when
 *   recording started, so when the earliest recorded row falls inside
 *   (or after) a window the report says recording may be partial
 *   instead of presenting pre-recording days as proven zeros.
 * - "Cereri (lead-uri)" are the recorded inquiries counter, labelled
 *   as such — not a CRM lead list, no names/contacts ever leave here.
 * - Viewings held/upcoming come from appointment rows (start_at +
 *   status); feedback is the Phase 53 aggregate with its n= floor —
 *   dimension/tag detail stays hidden below the floor here too.
 * - Price context is the comparable median position with n=, or an
 *   explicit insufficient state. Asking prices, not transactions.
 */

export const OWNER_WEEKLY_WINDOW_DAYS = 7
export const OWNER_WEEKLY_HONESTY =
  'Raport generat la vizită, din datele înregistrate pentru acest anunț. ' +
  'HQS nu îl trimite automat săptămânal — nu există un programator activ. ' +
  'Îl poți copia sau îți poți deschide propriul client de email, adresat ție, și îl trimiți tu.'

const DAY_MS = 24 * 60 * 60 * 1000

export interface WeeklyTotals {
  views: number
  favorites: number
  inquiries: number
  viewingsBooked: number
}

export interface OwnerWeeklyAppointmentRow {
  property_id?: string | null
  status?: string | null
  start_at?: string | null
  requested_at?: string | null
}

export interface OwnerWeeklyPriceContext {
  propertyPricePerSqm: number | null
  marketMedian: number | null
  differencePercent: number | null
  comparableCount: number
  hasComparison: boolean
  position: 'below-quartiles' | 'within-quartiles' | 'above-quartiles' | 'unknown'
  suggestedRange: { min: number; max: number } | null
}

export interface OwnerWeeklyReport {
  propertyId: string
  propertyTitle: string
  currency: string
  /** Inclusive UTC date bounds, YYYY-MM-DD. */
  windowStart: string
  windowEnd: string
  previousStart: string
  previousEnd: string
  current: WeeklyTotals
  previous: WeeklyTotals
  /** Days in the current window that have a metric row. */
  recordedDays: number
  /** Earliest metric row loaded for this property, or null. */
  earliestRecordedDate: string | null
  /** True when recording may not cover the full 14 days compared. */
  recordingPartial: boolean
  /** Appointments whose start fell in the window, by outcome. */
  viewingsHeld: number
  viewingsNoShow: number
  viewingsCancelled: number
  /** Confirmed/pending appointments starting in the next 7 days. */
  upcomingConfirmed: number
  upcomingPending: number
  feedback: {
    responses: number
    ratedCount: number
    averageRating: number | null
    wouldProceed: number
    wouldNotProceed: number
    sufficient: boolean
  }
  price: OwnerWeeklyPriceContext
  generatedAt: string
}

function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function validCount(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0
}

function totalsFor(
  metrics: readonly PropertyMetric[],
  propertyId: string,
  start: string,
  end: string,
): { totals: WeeklyTotals; recordedDays: number } {
  const totals: WeeklyTotals = { views: 0, favorites: 0, inquiries: 0, viewingsBooked: 0 }
  const days = new Set<string>()
  for (const row of metrics) {
    if (!row || row.property_id !== propertyId) continue
    const date = typeof row.metric_date === 'string' ? row.metric_date.slice(0, 10) : ''
    if (date < start || date > end) continue
    days.add(date)
    totals.views += validCount(row.views)
    totals.favorites += validCount(row.favorites)
    totals.inquiries += validCount(row.inquiries)
    totals.viewingsBooked += validCount(row.viewings)
  }
  return { totals, recordedDays: days.size }
}

const HELD = new Set(['COMPLETED', 'DONE'])
const NO_SHOW = new Set(['NO_SHOW'])
const CANCELLED = new Set(['CANCELLED', 'CANCELLED_BY_CLIENT', 'CANCELLED_BY_AGENT'])
const CONFIRMED = new Set(['CONFIRMED', 'CHECKED_IN'])
const PENDING = new Set(['PENDING'])

export function buildOwnerWeeklyReport(input: {
  propertyId: string
  propertyTitle: string
  currency?: string | null
  metrics: readonly PropertyMetric[]
  appointments: readonly OwnerWeeklyAppointmentRow[]
  feedback: ListingFeedbackAggregate
  price: OwnerWeeklyPriceContext
  now?: Date
}): OwnerWeeklyReport {
  const now = input.now ?? new Date()
  const windowEnd = utcDayKey(now)
  const windowStart = utcDayKey(new Date(now.getTime() - 6 * DAY_MS))
  const previousEnd = utcDayKey(new Date(now.getTime() - 7 * DAY_MS))
  const previousStart = utcDayKey(new Date(now.getTime() - 13 * DAY_MS))

  const current = totalsFor(input.metrics, input.propertyId, windowStart, windowEnd)
  const previous = totalsFor(input.metrics, input.propertyId, previousStart, previousEnd)

  let earliestRecordedDate: string | null = null
  for (const row of input.metrics) {
    if (!row || row.property_id !== input.propertyId) continue
    const date = typeof row.metric_date === 'string' ? row.metric_date.slice(0, 10) : ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    if (earliestRecordedDate === null || date < earliestRecordedDate) earliestRecordedDate = date
  }

  let viewingsHeld = 0
  let viewingsNoShow = 0
  let viewingsCancelled = 0
  let upcomingConfirmed = 0
  let upcomingPending = 0
  const nextWeekEnd = utcDayKey(new Date(now.getTime() + 7 * DAY_MS))
  for (const row of input.appointments) {
    if (!row || (row.property_id && row.property_id !== input.propertyId)) continue
    const start = typeof row.start_at === 'string' ? row.start_at.slice(0, 10) : ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) continue
    const status = String(row.status ?? '').toUpperCase()
    if (start >= windowStart && start <= windowEnd) {
      if (HELD.has(status)) viewingsHeld += 1
      else if (NO_SHOW.has(status)) viewingsNoShow += 1
      else if (CANCELLED.has(status)) viewingsCancelled += 1
    } else if (start > windowEnd && start <= nextWeekEnd) {
      if (CONFIRMED.has(status)) upcomingConfirmed += 1
      else if (PENDING.has(status)) upcomingPending += 1
    }
  }

  return {
    propertyId: input.propertyId,
    propertyTitle: input.propertyTitle,
    currency: (input.currency ?? 'EUR').trim().toUpperCase() || 'EUR',
    windowStart,
    windowEnd,
    previousStart,
    previousEnd,
    current: current.totals,
    previous: previous.totals,
    recordedDays: current.recordedDays,
    earliestRecordedDate,
    recordingPartial: earliestRecordedDate === null || earliestRecordedDate > previousStart,
    viewingsHeld,
    viewingsNoShow,
    viewingsCancelled,
    upcomingConfirmed,
    upcomingPending,
    feedback: {
      responses: input.feedback.responses,
      ratedCount: input.feedback.ratedCount,
      averageRating: input.feedback.averageRating,
      wouldProceed: input.feedback.wouldProceed,
      wouldNotProceed: input.feedback.wouldNotProceed,
      sufficient: input.feedback.sufficient,
    },
    price: input.price,
    generatedAt: now.toISOString(),
  }
}

function delta(current: number, previous: number): string {
  const diff = current - previous
  if (diff === 0) return 'la fel ca săptămâna anterioară'
  return diff > 0
    ? `+${diff} față de săptămâna anterioară (${previous})`
    : `${diff} față de săptămâna anterioară (${previous})`
}

function money(value: number, currency: string): string {
  return `${Math.round(value).toLocaleString('ro-RO')} ${currency}`
}

const POSITION_LABEL: Record<OwnerWeeklyPriceContext['position'], string> = {
  'below-quartiles': 'sub intervalul obișnuit al comparabilelor (sub Q1)',
  'within-quartiles': 'în intervalul obișnuit al comparabilelor (Q1–Q3)',
  'above-quartiles': 'peste intervalul obișnuit al comparabilelor (peste Q3)',
  unknown: 'poziție nedeterminată din eșantionul disponibil',
}

/** Plain-text report for copy / mailto-self. No contact data, ever. */
export function ownerWeeklyReportText(report: OwnerWeeklyReport): string {
  const lines: string[] = [
    `Raport săptămânal — ${report.propertyTitle}`,
    `Perioada: ${report.windowStart} – ${report.windowEnd} (comparat cu ${report.previousStart} – ${report.previousEnd})`,
    '',
    `Vizualizări: ${report.current.views} (${delta(report.current.views, report.previous.views)})`,
    `Favorite noi (net): ${report.current.favorites} (${delta(report.current.favorites, report.previous.favorites)})`,
    `Cereri înregistrate (lead-uri): ${report.current.inquiries} (${delta(report.current.inquiries, report.previous.inquiries)})`,
    `Vizionări programate (înregistrate): ${report.current.viewingsBooked} (${delta(report.current.viewingsBooked, report.previous.viewingsBooked)})`,
    `Vizionări desfășurate în perioadă: ${report.viewingsHeld} finalizate, ${report.viewingsNoShow} neprezentări, ${report.viewingsCancelled} anulări`,
    `Următoarele 7 zile: ${report.upcomingConfirmed} vizionări confirmate, ${report.upcomingPending} în așteptare`,
    '',
  ]
  if (report.feedback.responses > 0) {
    lines.push(
      `Feedback după vizionări (total înregistrat): n=${report.feedback.responses} răspunsuri` +
        (report.feedback.averageRating !== null
          ? `, medie ${report.feedback.averageRating.toFixed(1)}/5 din n=${report.feedback.ratedCount} evaluări`
          : ', fără evaluări numerice') +
        `; vor să continue: ${report.feedback.wouldProceed}, nu continuă: ${report.feedback.wouldNotProceed}.`,
    )
    if (!report.feedback.sufficient) {
      lines.push(
        `Detaliul pe dimensiuni/etichete rămâne ascuns sub n≥${FEEDBACK_AGGREGATE_FLOOR} răspunsuri (acum n=${report.feedback.responses}).`,
      )
    }
  } else {
    lines.push('Feedback după vizionări: niciun răspuns înregistrat încă (n=0).')
  }
  lines.push('')
  if (report.price.hasComparison && report.price.marketMedian !== null) {
    lines.push(
      `Context de preț: mediana comparabilelor ${money(report.price.marketMedian, report.currency)}/m² ` +
        `(n=${report.price.comparableCount} anunțuri publicate similare)` +
        (report.price.propertyPricePerSqm !== null
          ? `; anunțul tău: ${money(report.price.propertyPricePerSqm, report.currency)}/m²` +
            (report.price.differencePercent !== null
              ? ` (${report.price.differencePercent > 0 ? '+' : ''}${report.price.differencePercent.toFixed(1)}% față de mediană)`
              : '')
          : '') +
        ` — ${POSITION_LABEL[report.price.position]}.`,
    )
    if (report.price.suggestedRange) {
      lines.push(
        `Interval orientativ din Q1–Q3 pentru suprafața ta: ${money(report.price.suggestedRange.min, report.currency)} – ${money(report.price.suggestedRange.max, report.currency)}.`,
      )
    }
  } else {
    lines.push(
      `Context de preț: date insuficiente — n=${report.price.comparableCount} anunțuri comparabile ` +
        `(necesar n≥3 pentru o mediană). Nu afișăm o referință inventată.`,
    )
  }
  lines.push(
    '',
    report.recordingPartial
      ? `Notă: contorizarea zilnică începe la ${report.earliestRecordedDate ?? 'o dată neînregistrată'}; ` +
          'zilele dinaintea ei nu sunt zero dovedit, iar comparația poate fi parțială.'
      : `Contorizare zilnică disponibilă pentru toată perioada comparată (din ${report.earliestRecordedDate}).`,
    'Prețurile comparabilelor sunt prețuri de listare, nu de tranzacție; raportul nu este o evaluare ANEVAR.',
    OWNER_WEEKLY_HONESTY,
  )
  return lines.join('\n')
}

/** mailto: to the owner's own address only; they press send themselves. */
export function ownerWeeklyReportMailto(report: OwnerWeeklyReport, ownEmail: string): string | null {
  const email = ownEmail.trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  const subject = `Raport săptămânal — ${report.propertyTitle} (${report.windowStart} – ${report.windowEnd})`
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(ownerWeeklyReportText(report))}`
}
