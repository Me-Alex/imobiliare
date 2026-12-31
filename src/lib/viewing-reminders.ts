/**
 * Viewing reminders (Phase 64) — computed on open, never scheduled.
 *
 * Honesty constraints:
 * - There is NO scheduler/cron that sends viewing reminders. This list
 *   is arithmetic over the recorded viewing rows at the moment the
 *   page is opened (or the user presses recalculate); if the page is
 *   closed, nothing is sent, shown or queued. The UI states exactly
 *   that, with the computation time.
 * - The only reminder that can fire while the user is away is the
 *   VALARM inside a .ics file the user downloads/imports (or the
 *   Phase 35 subscribed feed) — their calendar app does the reminding
 *   and may ignore alarms, especially in subscribed calendars.
 * - Only confirmed / checked-in / pending rows can appear. Pending is
 *   always labelled unconfirmed. Cancelled, completed, no-show and
 *   unknown statuses are excluded and counted, never silently dropped;
 *   likewise past, invalid and beyond-horizon rows are counted.
 * - Times are Europe/Bucharest wall times converted with
 *   bucharestWallToInstant (DST-correct). A wall time inside the
 *   spring-forward gap does not exist, so that row is counted invalid
 *   rather than guessed; an ambiguous fall-back time resolves to its
 *   first occurrence (documented behaviour of the shared helper).
 * - No email is sent from here. The staff-triggered notify endpoint
 *   (appointments-v2/notify) is a manual action, not a reminder
 *   schedule, and is not wired into this list.
 */
import { bucharestDateOf, bucharestWallToInstant, addDays } from './viewing-availability'
import {
  buildViewingDayPlan,
  buildViewingIcs,
  isRealDate,
  recordedLocation,
  timeToMinutes,
  type ViewingDayInput,
} from './viewing-day-planner'

export const VIEWING_REMINDER_HORIZON_DAYS = 7
/** Starts within this many minutes are flagged "starting soon". */
export const VIEWING_REMINDER_SOON_MINUTES = 120

export const VIEWING_REMINDERS_HONESTY =
  'Lista se calculează când deschizi pagina, din vizionările '
  + 'înregistrate. HQS nu are un programator de mementouri: nu trimite '
  + 'automat emailuri sau notificări la o anumită oră și, dacă pagina '
  + 'este închisă, nu se întâmplă nimic. Pentru un memento când nu ești '
  + 'aici, descarcă fișierul .ics (alarme cu o zi și cu o oră înainte) '
  + 'și importă-l în calendarul tău — aplicația de calendar afișează '
  + 'mementoul, dacă acceptă alarmele.'

export type ViewingReminderBucket =
  | 'in-progress'
  | 'starting-soon'
  | 'today'
  | 'tomorrow'
  | 'coming-days'

export const VIEWING_REMINDER_BUCKET_LABELS: Record<ViewingReminderBucket, string> = {
  'in-progress': 'În desfășurare acum',
  'starting-soon': 'Începe curând',
  today: 'Astăzi',
  tomorrow: 'Mâine',
  'coming-days': 'În zilele următoare',
}

export interface ViewingReminder {
  input: ViewingDayInput
  /** 'confirmed' | 'checked_in' | 'pending' — pending is unconfirmed. */
  status: 'confirmed' | 'checked_in' | 'pending'
  bucket: ViewingReminderBucket
  /** Signed whole minutes until the recorded start (negative = started). */
  startsInMinutes: number
  /** Signed whole minutes until the recorded end. */
  endsInMinutes: number
  /** Recorded location only; null when no address is recorded. */
  location: string | null
}

export interface ViewingReminderExclusions {
  /** cancelled / cancelled_by_client / cancelled_by_agent. */
  cancelled: number
  /** completed / no_show / any other non-active status. */
  closedOrOther: number
  /** Active rows whose recorded end is already past. */
  past: number
  /** Bad date/time, end not after start, or nonexistent DST wall time. */
  invalid: number
  /** Active rows starting after the horizon. */
  beyondHorizon: number
}

export interface ViewingRemindersResult {
  /** Chronological; confirmed before pending on identical starts. */
  reminders: ViewingReminder[]
  excluded: ViewingReminderExclusions
  horizonDays: number
  /** ISO instant the list was computed for (the injected clock). */
  computedAt: string
}

const CANCELLED_STATUSES = new Set(['cancelled', 'cancelled_by_client', 'cancelled_by_agent'])

function bucketFor(
  input: ViewingDayInput,
  startsInMinutes: number,
  todayBucharest: string,
): ViewingReminderBucket {
  if (startsInMinutes <= 0) return 'in-progress'
  if (startsInMinutes <= VIEWING_REMINDER_SOON_MINUTES) return 'starting-soon'
  if (input.date === todayBucharest) return 'today'
  if (input.date === addDays(todayBucharest, 1)) return 'tomorrow'
  return 'coming-days'
}

/**
 * Build the on-open reminder list. `now` is injected so the caller can
 * show exactly when it was computed and tests stay deterministic.
 */
export function buildViewingReminders(
  viewings: readonly ViewingDayInput[],
  options: { now?: Date; horizonDays?: number } = {},
): ViewingRemindersResult {
  const now = options.now ?? new Date()
  const horizonDays = options.horizonDays ?? VIEWING_REMINDER_HORIZON_DAYS
  const horizonMs = horizonDays * 24 * 60 * 60_000
  const todayBucharest = bucharestDateOf(now)
  const excluded: ViewingReminderExclusions = {
    cancelled: 0, closedOrOther: 0, past: 0, invalid: 0, beyondHorizon: 0,
  }
  const reminders: ViewingReminder[] = []

  for (const input of viewings) {
    if (CANCELLED_STATUSES.has(input.status)) { excluded.cancelled += 1; continue }
    if (input.status !== 'confirmed' && input.status !== 'checked_in' && input.status !== 'pending') {
      excluded.closedOrOther += 1; continue
    }
    if (
      !isRealDate(input.date)
      || timeToMinutes(input.startTime) === null
      || timeToMinutes(input.endTime) === null
      || (timeToMinutes(input.endTime) ?? 0) <= (timeToMinutes(input.startTime) ?? 0)
    ) {
      excluded.invalid += 1; continue
    }
    const start = bucharestWallToInstant(input.date, input.startTime)
    const end = bucharestWallToInstant(input.date, input.endTime)
    if (!start || !end || end.getTime() <= start.getTime()) {
      excluded.invalid += 1; continue
    }
    if (end.getTime() <= now.getTime()) { excluded.past += 1; continue }
    if (start.getTime() - now.getTime() > horizonMs) { excluded.beyondHorizon += 1; continue }
    const startsInMinutes = Math.round((start.getTime() - now.getTime()) / 60_000)
    reminders.push({
      input,
      status: input.status,
      bucket: bucketFor(input, startsInMinutes, todayBucharest),
      startsInMinutes,
      endsInMinutes: Math.round((end.getTime() - now.getTime()) / 60_000),
      location: recordedLocation(input),
    })
  }

  reminders.sort((a, b) =>
    a.startsInMinutes - b.startsInMinutes
    || (a.status === 'pending' ? 1 : 0) - (b.status === 'pending' ? 1 : 0)
    || a.input.id.localeCompare(b.input.id))

  return { reminders, excluded, horizonDays, computedAt: now.toISOString() }
}

/** Romanian relative label, e.g. "în 45 min", "în 3 h 20 min", "a început acum 10 min". */
export function viewingReminderWhenLabel(reminder: ViewingReminder): string {
  const { startsInMinutes, endsInMinutes, status } = reminder
  if (startsInMinutes <= 0) {
    const startedAgo = Math.abs(startsInMinutes)
    const base = startedAgo === 0
      ? 'începe acum'
      : `a început acum ${formatMinutesRo(startedAgo)}`
    return status === 'checked_in'
      ? `${base} · prezență confirmată, se termină în ${formatMinutesRo(Math.max(endsInMinutes, 0))}`
      : `${base} · se termină în ${formatMinutesRo(Math.max(endsInMinutes, 0))}`
  }
  return `în ${formatMinutesRo(startsInMinutes)}`
}

export function formatMinutesRo(totalMinutes: number): string {
  if (totalMinutes < 60) return `${totalMinutes} min`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours < 24) return minutes ? `${hours} h ${minutes} min` : `${hours} h`
  const days = Math.floor(hours / 24)
  const restHours = hours % 24
  const dayLabel = days === 1 ? '1 zi' : `${days} zile`
  return restHours ? `${dayLabel} ${restHours} h` : dayLabel
}

export interface ViewingReminderIcsResult {
  ics: string
  /** Events written (confirmed/checked-in, plus pending if requested). */
  included: number
  /** Pending reminders left out when includePending is false. */
  excludedPending: number
}

/**
 * .ics for exactly the reminder horizon, delegating event building to
 * the Phase 24 planner export (same VTIMEZONE, escaping and VALARMs).
 * Static copy: re-download after any change or cancellation.
 */
export function buildViewingReminderIcs(
  result: ViewingRemindersResult,
  options: { includePending?: boolean; now?: Date } = {},
): ViewingReminderIcsResult {
  const includePending = options.includePending ?? false
  const includedReminders = result.reminders.filter(
    (reminder) => includePending || reminder.status !== 'pending',
  )
  const plan = buildViewingDayPlan(includedReminders.map((reminder) => reminder.input))
  return {
    ics: buildViewingIcs(plan, { includePending, now: options.now }),
    included: includedReminders.length,
    excludedPending: result.reminders.length - includedReminders.length,
  }
}
