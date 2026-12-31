/**
 * Viewing day planner (Phase 24).
 *
 * Honesty constraints:
 * - Input is the recorded viewing rows only (date/start/end are already
 *   Europe/Bucharest wall times, see viewing-documents.ts). Nothing is
 *   invented: a missing address/coordinate stays missing and is labelled.
 * - The booked order is chronological — appointments have fixed times, so
 *   the planner never silently reorders them. A separate nearest-neighbour
 *   suggestion by straight-line (haversine) distance is offered only when
 *   every confirmed stop that day has recorded coordinates; it is labelled
 *   straight-line distance, never travel time, and does not change times.
 * - Gaps/overlaps are arithmetic on the recorded intervals only. A short
 *   gap is flagged against an explicit threshold, not a travel estimate.
 * - .ics export uses TZID=Europe/Bucharest with a VTIMEZONE (EET/EEST),
 *   includes LOCATION only when an address is recorded, and never includes
 *   contact details or private notes. VALARM entries (Phase 64) are
 *   instructions for the user's own calendar app, which may honour or
 *   ignore them — HQS runs no scheduler and sends no reminder itself.
 */
import { haversineKm } from './map-area'

/** Explicit row shape consumed here — a structural subset of Vizionare. */
export interface ViewingDayInput {
  id: string
  propertyTitle: string
  /** YYYY-MM-DD, Europe/Bucharest wall date. */
  date: string
  /** HH:MM wall time. */
  startTime: string
  /** HH:MM wall time, same recorded day. */
  endTime: string
  status: string
  staffName?: string | null
  propertyAddress?: string | null
  propertyZone?: string | null
  propertyCity?: string | null
  propertyLat?: number | null
  propertyLng?: number | null
}

export type ViewingDayFlag =
  | 'overlap-previous'
  | 'short-gap'
  | 'invalid-interval'
  | 'missing-coordinates'
  | 'conflicts-with-confirmed'

export interface PlannedViewing {
  input: ViewingDayInput
  startMinutes: number
  endMinutes: number
  /** Minutes between previous confirmed end and this start; null = first/invalid. */
  gapFromPreviousMinutes: number | null
  /** Straight-line km from previous confirmed stop; null = coordinates missing. */
  legFromPreviousKm: number | null
  flags: ViewingDayFlag[]
}

export interface SuggestedRoute {
  /** Viewing ids in nearest-neighbour order from the first booked stop. */
  orderIds: string[]
  totalStraightLineKm: number
  /** True when the suggestion differs from the booked chronological order. */
  differsFromBooked: boolean
}

export interface ViewingDay {
  date: string
  /** confirmed + checked_in, chronological. */
  confirmed: PlannedViewing[]
  /** pending, chronological, always labelled separately. */
  pending: PlannedViewing[]
  /** Null unless >=2 confirmed stops and all have coordinates. */
  suggestedRoute: SuggestedRoute | null
  /** Why no route suggestion, when confirmed stops exist but it is null. */
  suggestedRouteUnavailableReason: string | null
}

export interface ViewingDayPlan {
  days: ViewingDay[]
  /** Rows dropped because date/time could not be parsed as recorded. */
  invalid: { id: string; reason: string }[]
  /** Confirmed/pending rows before `fromDate` (excluded from days). */
  pastExcluded: number
}

/** Gaps below this are flagged for attention — a threshold, not travel time. */
export const SHORT_GAP_MINUTES = 30

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export function isRealDate(date: string): boolean {
  if (!DATE_RE.test(date)) return false
  const [y = 0, m = 0, d = 0] = date.split('-').map(Number)
  const parsed = new Date(Date.UTC(y, m - 1, d))
  return parsed.getUTCFullYear() === y && parsed.getUTCMonth() === m - 1 && parsed.getUTCDate() === d
}

export function timeToMinutes(time: string): number | null {
  const match = TIME_RE.exec(time)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

export function hasRecordedCoordinates(
  input: ViewingDayInput,
): input is ViewingDayInput & { propertyLat: number; propertyLng: number } {
  const { propertyLat: lat, propertyLng: lng } = input
  return (
    typeof lat === 'number' && typeof lng === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 &&
    !(lat === 0 && lng === 0)
  )
}

function planEntry(input: ViewingDayInput): PlannedViewing {
  const startMinutes = timeToMinutes(input.startTime) ?? 0
  const endMinutes = timeToMinutes(input.endTime) ?? 0
  const flags: ViewingDayFlag[] = []
  if (endMinutes <= startMinutes) flags.push('invalid-interval')
  if (!hasRecordedCoordinates(input)) flags.push('missing-coordinates')
  return { input, startMinutes, endMinutes, gapFromPreviousMinutes: null, legFromPreviousKm: null, flags }
}

function suggestRoute(confirmed: PlannedViewing[]): SuggestedRoute | null {
  if (confirmed.length < 2 || !confirmed.every((entry) => hasRecordedCoordinates(entry.input))) return null
  const remaining = confirmed.slice(1)
  const order: PlannedViewing[] = [confirmed[0]!]
  let total = 0
  while (remaining.length) {
    const current = order[order.length - 1]!.input as ViewingDayInput & { propertyLat: number; propertyLng: number }
    let bestIndex = 0
    let bestKm = Infinity
    remaining.forEach((entry, index) => {
      const target = entry.input as ViewingDayInput & { propertyLat: number; propertyLng: number }
      const km = haversineKm(
        { lat: current.propertyLat, lng: current.propertyLng },
        { lat: target.propertyLat, lng: target.propertyLng },
      )
      if (km < bestKm) { bestKm = km; bestIndex = index }
    })
    total += bestKm
    order.push(remaining.splice(bestIndex, 1)[0]!)
  }
  const orderIds = order.map((entry) => entry.input.id)
  return {
    orderIds,
    totalStraightLineKm: total,
    differsFromBooked: orderIds.some((id, index) => id !== confirmed[index]!.input.id),
  }
}

export function buildViewingDayPlan(
  viewings: ViewingDayInput[],
  options: { fromDate?: string } = {},
): ViewingDayPlan {
  const invalid: ViewingDayPlan['invalid'] = []
  let pastExcluded = 0
  const byDate = new Map<string, { confirmed: PlannedViewing[]; pending: PlannedViewing[] }>()

  for (const viewing of viewings) {
    const isConfirmed = viewing.status === 'confirmed' || viewing.status === 'checked_in'
    const isPending = viewing.status === 'pending'
    if (!isConfirmed && !isPending) continue
    if (!isRealDate(viewing.date)) { invalid.push({ id: viewing.id, reason: 'invalid-date' }); continue }
    if (timeToMinutes(viewing.startTime) === null || timeToMinutes(viewing.endTime) === null) {
      invalid.push({ id: viewing.id, reason: 'invalid-time' }); continue
    }
    if (options.fromDate && isRealDate(options.fromDate) && viewing.date < options.fromDate) {
      pastExcluded += 1; continue
    }
    const bucket = byDate.get(viewing.date) ?? { confirmed: [], pending: [] }
    ;(isConfirmed ? bucket.confirmed : bucket.pending).push(planEntry(viewing))
    byDate.set(viewing.date, bucket)
  }

  const byStart = (a: PlannedViewing, b: PlannedViewing) =>
    a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes || a.input.id.localeCompare(b.input.id)

  const days: ViewingDay[] = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, bucket]) => {
      const confirmed = bucket.confirmed.sort(byStart)
      const pending = bucket.pending.sort(byStart)
      confirmed.forEach((entry, index) => {
        if (index === 0) return
        const previous = confirmed[index - 1]!
        if (!previous.flags.includes('invalid-interval') && !entry.flags.includes('invalid-interval')) {
          entry.gapFromPreviousMinutes = entry.startMinutes - previous.endMinutes
          if (entry.gapFromPreviousMinutes < 0) entry.flags.push('overlap-previous')
          else if (entry.gapFromPreviousMinutes < SHORT_GAP_MINUTES) entry.flags.push('short-gap')
        }
        if (hasRecordedCoordinates(previous.input) && hasRecordedCoordinates(entry.input)) {
          entry.legFromPreviousKm = haversineKm(
            { lat: previous.input.propertyLat, lng: previous.input.propertyLng },
            { lat: entry.input.propertyLat, lng: entry.input.propertyLng },
          )
        }
      })
      for (const entry of pending) {
        if (entry.flags.includes('invalid-interval')) continue
        const conflicts = confirmed.some((other) =>
          !other.flags.includes('invalid-interval') &&
          entry.startMinutes < other.endMinutes && other.startMinutes < entry.endMinutes)
        if (conflicts) entry.flags.push('conflicts-with-confirmed')
      }
      const suggestedRoute = suggestRoute(confirmed)
      return {
        date,
        confirmed,
        pending,
        suggestedRoute,
        suggestedRouteUnavailableReason:
          suggestedRoute || confirmed.length < 2
            ? null
            : 'Coordonate lipsă pentru cel puțin o vizionare confirmată; ordinea sugerată nu poate fi calculată.',
      }
    })

  return { days, invalid, pastExcluded }
}

/** Today's date in Europe/Bucharest as YYYY-MM-DD. */
export function bucharestToday(now: Date = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now).map((part) => [part.type, part.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

// ── .ics export ─────────────────────────────────────────────────────────────

/** Shared with the Phase 35 calendar feed; do not fork the rules. */
export const BUCHAREST_VTIMEZONE_LINES = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Bucharest',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0300',
  'TZNAME:EEST',
  'DTSTART:19700329T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0300',
  'TZOFFSETTO:+0200',
  'TZNAME:EET',
  'DTSTART:19701025T040000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
]

export function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Fold to <=75 octets per line (RFC 5545), UTF-8 aware. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder()
  if (encoder.encode(line).length <= 75) return line
  const chunks: string[] = []
  let current = ''
  let limit = 75
  for (const char of line) {
    if (encoder.encode(current + char).length > limit) {
      chunks.push(current)
      current = char
      limit = 74 // continuation lines start with a space
    } else {
      current += char
    }
  }
  chunks.push(current)
  return chunks.join('\r\n ')
}

function icsLocal(date: string, time: string): string {
  return `${date.replace(/-/g, '')}T${time.replace(':', '')}00`
}

function icsStamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/** Recorded location parts only; null when no address is recorded. */
export function recordedLocation(input: ViewingDayInput): string | null {
  const address = input.propertyAddress?.trim()
  if (!address) return null
  return [address, input.propertyZone?.trim(), input.propertyCity?.trim()]
    .filter((part): part is string => Boolean(part))
    .join(', ')
}

/** Alarm offsets written into viewing .ics events (Phase 64). */
export const VIEWING_ICS_ALARM_TRIGGERS = ['-P1D', '-PT1H'] as const

export const VIEWING_ICS_ALARM_HONESTY =
  'Mementourile din acest fișier (cu o zi și cu o oră înainte) le '
  + 'afișează aplicația ta de calendar, dacă le acceptă; HQS nu trimite '
  + 'mementouri automate. Copia descărcată este statică: dacă vizionarea '
  + 'se schimbă sau se anulează, descarcă fișierul din nou.'

/**
 * VALARM lines for one viewing event. Shared by the day-planner export
 * (Phase 24), the agent calendar feed (Phase 35) and the reminder
 * export (Phase 64) so the alarm rules never fork. Pending events get
 * the same alarms but their text says unconfirmed.
 */
export function viewingValarmLines(summary: string): string[] {
  return VIEWING_ICS_ALARM_TRIGGERS.flatMap((trigger) => [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summary)}`,
    `TRIGGER:${trigger}`,
    'END:VALARM',
  ])
}

export interface ViewingIcsOptions {
  /** Injected clock for DTSTAMP (tests / determinism). */
  now?: Date
  /** Include pending rows as STATUS:TENTATIVE. Default false. */
  includePending?: boolean
}

/**
 * Build a calendar file from a plan. Invalid-interval rows are excluded
 * (their recorded end is not after the start, so no honest event exists).
 */
export function buildViewingIcs(plan: ViewingDayPlan, options: ViewingIcsOptions = {}): string {
  const now = options.now ?? new Date()
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HQS Imobiliare//Viewing Day Planner//RO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...BUCHAREST_VTIMEZONE_LINES,
  ]
  for (const day of plan.days) {
    const entries = options.includePending ? [...day.confirmed, ...day.pending] : day.confirmed
    for (const entry of entries) {
      if (entry.flags.includes('invalid-interval')) continue
      const { input } = entry
      const pending = input.status === 'pending'
      lines.push('BEGIN:VEVENT')
      lines.push(`UID:viewing-${input.id}@hqsimobiliare.ro`)
      lines.push(`DTSTAMP:${icsStamp(now)}`)
      lines.push(`DTSTART;TZID=Europe/Bucharest:${icsLocal(day.date, input.startTime)}`)
      lines.push(`DTEND;TZID=Europe/Bucharest:${icsLocal(day.date, input.endTime)}`)
      const summary = `Vizionare: ${input.propertyTitle}${pending ? ' (în așteptare)' : ''}`
      lines.push(`SUMMARY:${escapeIcsText(summary)}`)
      lines.push(`STATUS:${pending ? 'TENTATIVE' : 'CONFIRMED'}`)
      const location = recordedLocation(input)
      if (location) lines.push(`LOCATION:${escapeIcsText(location)}`)
      const description = [
        pending ? 'Solicitare în așteptare — neconfirmată.' : 'Vizionare confirmată.',
        input.staffName?.trim() ? `Agent: ${input.staffName.trim()}` : null,
        VIEWING_ICS_ALARM_HONESTY,
      ].filter(Boolean).join('\n')
      lines.push(`DESCRIPTION:${escapeIcsText(description)}`)
      lines.push(...viewingValarmLines(summary))
      lines.push('END:VEVENT')
    }
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldIcsLine).join('\r\n') + '\r\n'
}
