/**
 * Viewing reschedule/cancel flow (Phase 106), pure state machine.
 *
 * Inventory: cancel existed for both sides (client
 * CANCELLED_BY_CLIENT, agency CANCELLED_BY_AGENT with mandatory
 * reason, DB trigger + audit events + exclusion constraint against
 * overlapping active slots for one staff member). Reschedule did
 * not: the UI cancelled the appointment and sent the client to
 * rebook from scratch — losing the slot if rebooking failed,
 * splitting history, and the DB trigger allowed slot changes only
 * by staff with no UI at all. Notifications fired only for new
 * requests, never for cancel/reschedule/confirm.
 *
 * Rules (mirrored in migration 20270101030000):
 * - Active = PENDING / REQUESTED / CONFIRMED. Only active viewings
 *   can be rescheduled or cancelled; CHECKED_IN can be cancelled by
 *   the agency only (existing DB rule), never rescheduled.
 * - Client reschedule moves the slot and returns the viewing to
 *   PENDING: the agency must reconfirm the new time. Staff
 *   reschedule keeps CONFIRMED (the agency itself chose the time).
 * - New slot: future, at least 60 minutes ahead, 15–240 minutes,
 *   different from the current one. Slot conflicts are decided by
 *   the database exclusion constraint + availability guard, never
 *   by browser state; the UI maps that rejection to a clear retry.
 * - Notifications are best-effort fan-out after the change is
 *   stored; the UI never claims delivery (see notify route).
 */

export type ViewingActor = 'client' | 'agency'

export const VIEWING_ACTIVE_STATUSES = ['PENDING', 'REQUESTED', 'CONFIRMED'] as const

export const RESCHEDULE_MIN_LEAD_MINUTES = 60
export const RESCHEDULE_MIN_DURATION_MINUTES = 15
export const RESCHEDULE_MAX_DURATION_MINUTES = 240
export const RESCHEDULE_DURATIONS = [30, 45, 60, 90] as const

export function normalizeViewingDbStatus(status: string): string {
  return status.trim().toUpperCase()
}

export function canRescheduleViewing(status: string): boolean {
  return (VIEWING_ACTIVE_STATUSES as readonly string[])
    .includes(normalizeViewingDbStatus(status))
}

export function canCancelViewing(status: string, actor: ViewingActor): boolean {
  const normalized = normalizeViewingDbStatus(status)
  if (canRescheduleViewing(normalized)) return true
  return actor === 'agency' && normalized === 'CHECKED_IN'
}

/** Status after a reschedule: client → PENDING (reconfirm), agency keeps. */
export function statusAfterReschedule(status: string, actor: ViewingActor): string {
  const normalized = normalizeViewingDbStatus(status)
  if (actor === 'client') return 'PENDING'
  return normalized === 'REQUESTED' ? 'PENDING' : normalized
}

export interface RescheduleSlotInput {
  currentStatus: string
  currentStartAt: string | null
  currentEndAt: string | null
  newStartAt: string
  newEndAt: string
  actor: ViewingActor
}

export type RescheduleValidation =
  | { ok: true; nextStatus: string; durationMinutes: number }
  | { ok: false; error: string }

export function validateReschedule(
  input: RescheduleSlotInput,
  now: Date = new Date(),
): RescheduleValidation {
  if (!canRescheduleViewing(input.currentStatus)) {
    return { ok: false, error: 'Doar o vizionare activă (în așteptare sau confirmată) poate fi reprogramată.' }
  }
  const start = Date.parse(input.newStartAt)
  const end = Date.parse(input.newEndAt)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return { ok: false, error: 'Intervalul ales nu este valid.' }
  }
  const durationMinutes = Math.round((end - start) / 60_000)
  if (durationMinutes < RESCHEDULE_MIN_DURATION_MINUTES
    || durationMinutes > RESCHEDULE_MAX_DURATION_MINUTES) {
    return {
      ok: false,
      error: `Durata trebuie să fie între ${RESCHEDULE_MIN_DURATION_MINUTES} și ${RESCHEDULE_MAX_DURATION_MINUTES} de minute.`,
    }
  }
  if (start - now.getTime() < RESCHEDULE_MIN_LEAD_MINUTES * 60_000) {
    return {
      ok: false,
      error: `Alege un interval cu cel puțin ${RESCHEDULE_MIN_LEAD_MINUTES} de minute în viitor, ca cealaltă parte să poată fi anunțată.`,
    }
  }
  const currentStart = input.currentStartAt ? Date.parse(input.currentStartAt) : NaN
  const currentEnd = input.currentEndAt ? Date.parse(input.currentEndAt) : NaN
  if (start === currentStart && end === currentEnd) {
    return { ok: false, error: 'Acesta este deja intervalul programat. Alege alt interval.' }
  }
  return {
    ok: true,
    nextStatus: statusAfterReschedule(input.currentStatus, input.actor),
    durationMinutes,
  }
}

/** Map database slot rejections to one honest retry message. */
export function rescheduleErrorMessage(error: { code?: string; message: string }): string {
  if (error.code === '23P01' || error.message.includes('appointments_active_staff_time_excl')) {
    return 'Intervalul tocmai a fost rezervat pentru acest agent. Programarea inițială rămâne neschimbată; alege altă oră.'
  }
  if (/nu este disponibil|nu este în disponibilitatea|prea aproape/i.test(error.message)) {
    return `${error.message} Programarea inițială rămâne neschimbată.`
  }
  if (/Doar personalul poate reprograma/i.test(error.message)) {
    return 'Reprogramarea de către client nu este încă activată în baza de date. Anulează și programează din nou, sau contactează agenția.'
  }
  return error.message
}

export type ViewingNotifyEvent = 'requested' | 'rescheduled' | 'cancelled'

export const VIEWING_NOTIFY_EVENTS: readonly ViewingNotifyEvent[] = [
  'requested', 'rescheduled', 'cancelled',
]

export function isViewingNotifyEvent(value: unknown): value is ViewingNotifyEvent {
  return typeof value === 'string'
    && (VIEWING_NOTIFY_EVENTS as readonly string[]).includes(value)
}

/**
 * Whether the stored row matches the claimed event. The notify
 * route re-reads the row under the caller's RLS and refuses to fan
 * out for a state the database does not show.
 */
export function viewingEventMatchesStatus(
  event: ViewingNotifyEvent,
  status: string,
): boolean {
  const normalized = normalizeViewingDbStatus(status)
  if (event === 'requested') return normalized === 'PENDING' || normalized === 'REQUESTED'
  if (event === 'rescheduled') return canRescheduleViewing(normalized)
  return normalized === 'CANCELLED_BY_CLIENT' || normalized === 'CANCELLED_BY_AGENT'
    || normalized === 'CANCELLED' || normalized === 'CANCELED'
}

/** Dedupe per appointment + event + row version + recipient. */
export function viewingNotifyDedupeKey(
  appointmentId: string,
  event: ViewingNotifyEvent,
  updatedAt: string,
  email: string,
): string {
  return `viewing:${appointmentId}:${event}:${updatedAt}:${email.toLowerCase()}`
}

export const RESCHEDULE_HONESTY =
  'Reprogramarea mută aceeași programare (istoricul rămâne unit). '
  + 'Dacă reprogramarea este făcută de client, noul interval trebuie '
  + 'reconfirmat de agenție. Dacă intervalul nou este ocupat, '
  + 'programarea inițială rămâne neschimbată.'
