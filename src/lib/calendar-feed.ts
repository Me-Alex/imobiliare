/**
 * Agent calendar feed (Phase 35): a subscribable, read-only .ics URL
 * guarded by a bearer token, over the agent's recorded appointments.
 *
 * Honesty constraints:
 * - This is a pull feed, not a sync: the calendar app decides when to
 *   re-fetch (often hourly or slower), edits in the calendar never
 *   flow back, and a revoked token stops future fetches but cannot
 *   delete copies already downloaded. The UI says exactly that.
 * - Only the SHA-256 hash of the token is stored (migration
 *   20261230020000); the raw token is shown once at generation and
 *   cannot be recovered afterwards — regenerate instead.
 * - Events carry property title, recorded address (when present) and
 *   status only. No client name/email/phone, no notes — anyone who
 *   obtains the link sees the agent's viewing schedule, so the feed
 *   must not become a client-data leak.
 * - Times are Europe/Bucharest wall times with the shared VTIMEZONE
 *   from the Phase 24 planner. Invalid intervals are excluded and
 *   counted, never repaired by guessing.
 */
import { bucharestWallParts, VIEWING_TIME_ZONE } from './viewing-availability'
import {
  BUCHAREST_VTIMEZONE_LINES,
  escapeIcsText,
  foldIcsLine,
  viewingValarmLines,
} from './viewing-day-planner'

export const CALENDAR_FEED_TOKEN_PREFIX = 'hqs_cal_'
/** 32 random bytes, base64url without padding = 43 chars. */
export const CALENDAR_FEED_TOKEN_BYTES = 32

export const CALENDAR_FEED_HONESTY =
  'Flux doar pentru citire: aplicația de calendar decide cât de des '
  + 'reîncarcă (adesea la o oră sau mai rar), modificările din calendar '
  + 'nu ajung înapoi aici, iar revocarea oprește încărcările viitoare, '
  + 'nu copiile deja descărcate. Oricine are linkul vede programul de '
  + 'vizionări (proprietate, adresă înregistrată, status) — fără date '
  + 'de contact ale clienților. Evenimentele conțin alarme cu o zi și '
  + 'cu o oră înainte, dar multe aplicații ignoră alarmele din '
  + 'calendarele abonate — verifică în aplicația ta; HQS nu trimite '
  + 'mementouri automate.'

const TOKEN_RE = /^hqs_cal_[A-Za-z0-9_-]{43}$/

export function isCalendarFeedTokenFormat(token: string): boolean {
  return TOKEN_RE.test(token)
}

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Generate a feed token. Randomness is injectable for tests; the
 * default is WebCrypto (browser, Workers and Node all provide it).
 */
export function generateCalendarFeedToken(
  randomBytes: (length: number) => Uint8Array = (length) =>
    crypto.getRandomValues(new Uint8Array(length)),
): string {
  const bytes = randomBytes(CALENDAR_FEED_TOKEN_BYTES)
  if (bytes.length !== CALENDAR_FEED_TOKEN_BYTES) {
    throw new Error('Calendar feed token needs exactly 32 random bytes.')
  }
  return CALENDAR_FEED_TOKEN_PREFIX + base64Url(bytes)
}

/** SHA-256 hex of the raw token — the only form ever stored/sent to the DB. */
export async function hashCalendarFeedToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function calendarFeedPath(token: string): string {
  return `/api/calendar-feed/${token}`
}

/** Token metadata as listed back to the agent — never the raw token. */
export interface CalendarFeedTokenInfo {
  id: string
  /** First chars of the raw token, for recognising which link is which. */
  tokenPrefix: string
  createdAt: string
  revokedAt: string | null
  /** Last successful feed fetch, or null = never fetched (not "synced"). */
  lastUsedAt: string | null
}

export interface CalendarFeedEvent {
  id: string
  propertyTitle: string
  /** ISO instants as recorded on the appointment. */
  startAt: string
  endAt: string
  /** Raw appointment status, e.g. CONFIRMED / PENDING. */
  status: string
  /** Recorded address line, or null when none is recorded. */
  location: string | null
  updatedAt: string | null
}

export interface CalendarFeedResult {
  ics: string
  included: number
  /** Rows dropped: unparseable/invalid interval or non-active status. */
  excluded: number
}

const ACTIVE_STATUSES = new Set(['PENDING', 'REQUESTED', 'CONFIRMED', 'CHECKED_IN'])

function icsLocal(instant: Date): string {
  const { date, time } = bucharestWallParts(instant)
  return `${date.replace(/-/g, '')}T${time.replace(':', '')}00`
}

function icsStamp(instant: Date): string {
  return instant.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export function buildCalendarFeedIcs(
  events: readonly CalendarFeedEvent[],
  options: { agentName: string; now?: Date },
): CalendarFeedResult {
  const now = options.now ?? new Date()
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HQS Imobiliare//Agent Calendar Feed//RO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`Vizionări HQS — ${options.agentName}`)}`,
    `X-WR-TIMEZONE:${VIEWING_TIME_ZONE}`,
    ...BUCHAREST_VTIMEZONE_LINES,
  ]
  let included = 0
  let excluded = 0
  const sorted = [...events].sort((a, b) => a.startAt.localeCompare(b.startAt))
  for (const event of sorted) {
    const start = new Date(event.startAt)
    const end = new Date(event.endAt)
    const status = event.status.toUpperCase()
    if (
      !ACTIVE_STATUSES.has(status)
      || !Number.isFinite(start.getTime())
      || !Number.isFinite(end.getTime())
      || end.getTime() <= start.getTime()
    ) {
      excluded += 1
      continue
    }
    const pending = status === 'PENDING' || status === 'REQUESTED'
    lines.push('BEGIN:VEVENT')
    lines.push(`UID:viewing-${event.id}@hqsimobiliare.ro`)
    lines.push(`DTSTAMP:${icsStamp(now)}`)
    const updated = event.updatedAt ? new Date(event.updatedAt) : null
    if (updated && Number.isFinite(updated.getTime())) {
      lines.push(`LAST-MODIFIED:${icsStamp(updated)}`)
    }
    lines.push(`DTSTART;TZID=${VIEWING_TIME_ZONE}:${icsLocal(start)}`)
    lines.push(`DTEND;TZID=${VIEWING_TIME_ZONE}:${icsLocal(end)}`)
    const summary = `Vizionare: ${event.propertyTitle}${pending ? ' (în așteptare)' : ''}`
    lines.push(`SUMMARY:${escapeIcsText(summary)}`)
    lines.push(`STATUS:${pending ? 'TENTATIVE' : 'CONFIRMED'}`)
    if (event.location?.trim()) {
      lines.push(`LOCATION:${escapeIcsText(event.location.trim())}`)
    }
    lines.push(`DESCRIPTION:${escapeIcsText(
      (pending
        ? 'Solicitare în așteptare — neconfirmată. Ore Europe/Bucharest. '
        : 'Vizionare confirmată. Ore Europe/Bucharest. ')
      + 'Alarmele (cu o zi și cu o oră înainte) le afișează aplicația '
      + 'de calendar, dacă le acceptă pentru calendare abonate; HQS nu '
      + 'trimite mementouri automate.',
    )}`)
    lines.push(...viewingValarmLines(summary))
    lines.push('END:VEVENT')
    included += 1
  }
  lines.push('END:VCALENDAR')
  return { ics: lines.map(foldIcsLine).join('\r\n') + '\r\n', included, excluded }
}
