/**
 * @deprecated This module is part of the legacy documents pipeline. New
 * code should import from `@/lib/documents` (the foundation module) or
 * `@/components/documents-v2` (the new visual surface). See
 * `src/lib/documents/README.md` for the migration plan. The module is
 * kept here for backwards compatibility with the 18+ files that still
 * depend on its types; do not add new consumers.
 */
import { supabase } from '@/lib/supabase'
import { VIEWING_BOOKING_TERMS, VIEWING_BOOKING_TERMS_VERSION } from '@/lib/constants'
import type { Vizionare } from '@/lib/types'
import type { User } from '@supabase/supabase-js'
import { relationRow } from './viewing-documents-shared'
import { bucharestWallToInstant } from './viewing-availability'
import {
  rescheduleErrorMessage, validateReschedule,
  type ViewingActor, type ViewingNotifyEvent,
} from './viewing-reschedule'
import { getAgencyLegalProfile } from './viewing-legal-documents'
import {
  isStructuredFeedbackMissingError,
  structuredFeedbackColumns,
  structuredFeedbackFromRow,
  validateStructuredFeedback,
  type StructuredViewingFeedback,
  type ViewingFeedbackRow,
} from './viewing-feedback'

export * from './viewing-legal-documents'
export { cleanViewingNotesForDocument } from './viewing-documents-shared'

// Appointment wall times are Europe/Bucharest regardless of the
// viewer's browser timezone.
const bucharestParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function formatDatePart(value: Date): string {
  const parts = Object.fromEntries(
    bucharestParts.formatToParts(value).map((part) => [part.type, part.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

function formatTimePart(value: Date): string {
  const parts = Object.fromEntries(
    bucharestParts.formatToParts(value).map((part) => [part.type, part.value]),
  )
  return `${parts.hour}:${parts.minute}`
}


function normalizeViewingStatus(value: unknown): Vizionare['status'] {
  const normalized = String(value || '').toUpperCase()
  if (normalized === 'CONFIRMED') return 'confirmed'
  if (normalized === 'CHECKED_IN') return 'checked_in'
  if (normalized === 'COMPLETED' || normalized === 'DONE') return 'completed'
  if (normalized === 'CANCELLED_BY_CLIENT') return 'cancelled_by_client'
  if (normalized === 'CANCELLED_BY_AGENT') return 'cancelled_by_agent'
  if (normalized === 'NO_SHOW') return 'no_show'
  if (normalized === 'CANCELLED' || normalized === 'CANCELED') return 'cancelled'
  return 'pending'
}

function mapViewing(row: Record<string, unknown>): Vizionare {
  const start = new Date(String(row.start_at || row.requested_at || row.created_at))
  const end = row.end_at
    ? new Date(String(row.end_at))
    : new Date(start.getTime() + 60 * 60 * 1000)
  const property = relationRow(row.properties)

  return {
    id: String(row.id),
    clientId: row.client_id ? String(row.client_id) : null,
    ownerId: property?.owner_id ? String(property.owner_id) : null,
    propertyId: String(row.property_reference || row.property_id || ''),
    propertyUuid: row.property_id ? String(row.property_id) : null,
    propertyTitle: String(row.property_title || property?.title || 'Proprietate'),
    userId: String(row.client_id || ''),
    userName: String(row.client_name || 'Client'),
    userEmail: String(row.client_email || ''),
    staffId: String(row.staff_reference || row.agent_id || ''),
    staffName: String(row.staff_name || 'Nealocat — de confirmat'),
    date: formatDatePart(start),
    startTime: formatTimePart(start),
    endTime: formatTimePart(end),
    status: normalizeViewingStatus(row.status),
    notes: String(row.notes || ''),
    createdAt: String(row.created_at || new Date().toISOString()),
    rating: row.rating == null ? undefined : Number(row.rating),
    feedback: row.feedback ? String(row.feedback) : undefined,
    wouldProceed: row.would_proceed == null ? undefined : Boolean(row.would_proceed),
    structuredFeedback: structuredFeedbackFromRow(row as ViewingFeedbackRow),
    checkedInAt: row.checked_in_at ? String(row.checked_in_at) : undefined,
    completedAt: row.completed_at
      ? String(row.completed_at)
      : normalizeViewingStatus(row.status) === 'completed'
        ? String(row.updated_at || row.end_at || '')
        : undefined,
    cancellationReason: row.cancellation_reason ? String(row.cancellation_reason) : undefined,
    noShowMarkedAt: row.no_show_marked_at ? String(row.no_show_marked_at) : undefined,
    checkInOpensAt: row.start_at && row.end_at ? new Date(start.getTime() - 30 * 60_000).toISOString() : undefined,
    noShowEligibleAt: row.end_at ? new Date(
      end.getTime() + Number(row.attendance_grace_minutes ?? 15) * 60_000,
    ).toISOString() : undefined,
    bookingTermsAcceptedAt: row.booking_terms_accepted_at
      ? String(row.booking_terms_accepted_at)
      : undefined,
    // Phase 24 day planner: recorded location only, absent stays absent.
    propertyAddress: property?.address ? String(property.address) : null,
    propertyZone: property?.zone ? String(property.zone) : null,
    propertyCity: property?.city ? String(property.city) : null,
    propertyLat: typeof property?.lat === 'number' && Number.isFinite(property.lat) ? property.lat : null,
    propertyLng: typeof property?.lng === 'number' && Number.isFinite(property.lng) ? property.lng : null,
  }
}

const VIEWING_SELECT = `
      id, client_id, client_name, client_email, requested_at, notes, status,
      property_id, property_reference, property_title, agent_id, staff_reference,
      staff_name, created_at, updated_at, start_at, end_at, rating, feedback,
      would_proceed, checked_in_at, completed_at, cancellation_reason,
      no_show_marked_at, attendance_grace_minutes, booking_terms_accepted_at,
      properties(title, address, zone, city, lat, lng, owner_id)
    `
const VIEWING_SELECT_STRUCTURED = VIEWING_SELECT.replace(
  'would_proceed,',
  'would_proceed, feedback_condition_rating, feedback_light_rating, feedback_layout_rating, feedback_price_rating, feedback_tags,',
)

export async function listViewings(signal?: AbortSignal): Promise<Vizionare[]> {
  const run = (select: string) => {
    const query = supabase
      .from('appointments')
      .select(select)
      .order('start_at', { ascending: false, nullsFirst: false })
    if (signal) query.abortSignal(signal)
    return query
  }
  // Pre-migration grace (Phase 53): without the structured columns the
  // legacy select still lists every viewing exactly as before.
  let result = await run(VIEWING_SELECT_STRUCTURED)
  if (result.error && isStructuredFeedbackMissingError(result.error)) {
    result = await run(VIEWING_SELECT)
  }
  if (result.error) throw new Error(result.error.message)
  return (result.data || []).map((row) => mapViewing(row as unknown as Record<string, unknown>))
}

export interface CreateViewingInput {
  user: User
  propertyId: string
  propertyTitle: string
  /** Real agent profile id, or null for a request-mode preference. */
  staffId: string | null
  staffName: string | null
  /** Exact instants (ISO). Slot mode: the declared slot. Request
   * mode: the preferred window — a preference, not a promise. */
  startAt: string
  endAt: string
  notes: string
  termsAccepted: boolean
  privacyAccepted: boolean
}

function toViewingBookingError(error: { code?: string; message: string }): Error {
  // PostgreSQL's exclusion constraint is the authority for availability. A
  // second browser may have selected the same local slot before it refreshes,
  // so turn the race-condition response into a useful next action.
  if (
    error.code === '23P01'
    || error.message.includes('appointments_active_staff_time_excl')
  ) {
    return new Error('Intervalul tocmai a fost rezervat. Alege o altă oră disponibilă.')
  }

  return new Error(error.message)
}

export async function createViewing(input: CreateViewingInput): Promise<Vizionare> {
  const startAt = new Date(input.startAt)
  const endAt = new Date(input.endAt)
  if (!input.termsAccepted || !input.privacyAccepted) {
    throw new Error('Acceptă regulile programării și informarea de confidențialitate.')
  }
  if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || endAt <= startAt) {
    throw new Error('Intervalul selectat nu este valid.')
  }
  if (startAt.getTime() <= Date.now()) {
    throw new Error('Programarea trebuie să fie într-un interval viitor.')
  }
  let propertyUuid: string | null = null

  const agency = await getAgencyLegalProfile()
  if (!agency || agency.status !== 'ACTIVE' || !agency.privacyNoticeUrl || !agency.privacyNoticeVersion) {
    throw new Error('Agenția trebuie să publice informarea GDPR înainte de a accepta programări.')
  }

  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.propertyId)) {
    const { data } = await supabase
      .from('properties')
      .select('id')
      .eq('id', input.propertyId)
      .maybeSingle()
    propertyUuid = data?.id || null
  }

  const { data, error } = await supabase
    .from('appointments')
    .insert({
      client_id: input.user.id,
      client_name: input.user.user_metadata?.full_name || input.user.email?.split('@')[0] || 'Client HQS',
      client_email: input.user.email || '',
      requested_at: new Date().toISOString(),
      start_at: startAt.toISOString(),
      end_at: endAt.toISOString(),
      property_id: propertyUuid,
      property_reference: input.propertyId,
      property_title: input.propertyTitle,
      staff_reference: input.staffId,
      staff_name: input.staffName,
      status: 'PENDING',
      notes: input.notes.trim() || null,
      source_id: crypto.randomUUID(),
      attendance_grace_minutes: VIEWING_BOOKING_TERMS.grace_minutes,
      booking_terms_version: VIEWING_BOOKING_TERMS_VERSION,
      booking_terms_accepted_at: new Date().toISOString(),
      booking_terms_snapshot: {
        ...VIEWING_BOOKING_TERMS,
        privacy_notice_version: agency.privacyNoticeVersion,
        privacy_notice_url: agency.privacyNoticeUrl,
      },
      privacy_notice_version: agency.privacyNoticeVersion,
    })
    .select(`
      id, client_id, client_name, client_email, requested_at, notes, status,
      property_id, property_reference, property_title, agent_id, staff_reference,
      staff_name, created_at, updated_at, start_at, end_at, rating, feedback,
      would_proceed, checked_in_at, completed_at, cancellation_reason,
      no_show_marked_at, attendance_grace_minutes, booking_terms_accepted_at,
      properties(title, address, zone, city, lat, lng, owner_id)
    `)
    .single()

  if (error) throw toViewingBookingError(error)
  return mapViewing(data as Record<string, unknown>)
}

async function transitionViewing(
  id: string,
  status: 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED_BY_CLIENT' | 'CANCELLED_BY_AGENT' | 'NO_SHOW',
  reason?: string,
): Promise<void> {
  const payload: Record<string, string> = { status, updated_at: new Date().toISOString() }
  if (reason?.trim()) payload.cancellation_reason = reason.trim()
  const { data, error } = await supabase
    .from('appointments')
    .update(payload)
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Tranziția nu este permisă pentru acest cont sau în starea curentă.')
}

export async function cancelViewing(id: string, reason = 'Anulare solicitată de client'): Promise<void> {
  await transitionViewing(id, 'CANCELLED_BY_CLIENT', reason)
}

export async function cancelViewingByAgent(id: string, reason: string): Promise<void> {
  if (reason.trim().length < 3) throw new Error('Motivul anulării este obligatoriu.')
  await transitionViewing(id, 'CANCELLED_BY_AGENT', reason)
}

/**
 * Phase 106: move the same appointment to a new slot (history stays
 * united; audit trigger records RESCHEDULED). Client moves land in
 * PENDING for agency reconfirmation, agency moves keep CONFIRMED.
 * Slot conflicts are decided by the database exclusion constraint /
 * availability guard — a rejection leaves the original untouched.
 * Pre-migration, a client move is rejected by the old staff-only
 * trigger and mapped to an honest fallback message.
 */
export async function rescheduleViewing(
  viewing: Pick<Vizionare, 'id' | 'status' | 'date' | 'startTime' | 'endTime'>,
  input: { date: string; startTime: string; durationMinutes: number; actor: ViewingActor },
): Promise<{ nextStatus: string }> {
  const start = bucharestWallToInstant(input.date, input.startTime)
  if (!start) throw new Error('Data sau ora aleasă nu există (verifică trecerea la ora de vară/iarnă).')
  const end = new Date(start.getTime() + input.durationMinutes * 60_000)
  const currentStart = bucharestWallToInstant(viewing.date, viewing.startTime)
  const currentEnd = bucharestWallToInstant(viewing.date, viewing.endTime)
  const validation = validateReschedule({
    currentStatus: viewing.status,
    currentStartAt: currentStart?.toISOString() ?? null,
    currentEndAt: currentEnd?.toISOString() ?? null,
    newStartAt: start.toISOString(),
    newEndAt: end.toISOString(),
    actor: input.actor,
  })
  if (!validation.ok) throw new Error(validation.error)
  const { data, error } = await supabase
    .from('appointments')
    .update({
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      status: validation.nextStatus,
      updated_at: new Date().toISOString(),
    })
    .eq('id', viewing.id)
    .select('id')
    .maybeSingle()
  if (error) throw new Error(rescheduleErrorMessage(error))
  if (!data) throw new Error('Reprogramarea nu este permisă pentru acest cont sau în starea curentă. Programarea inițială rămâne neschimbată.')
  return { nextStatus: validation.nextStatus }
}

/**
 * Best-effort notification fan-out after a stored cancel/reschedule
 * (Phase 106). Never throws and never claims delivery: the route
 * re-reads the row under the caller's RLS, dedupes per row version,
 * and records honest email states like the new-request fan-out.
 */
export async function requestViewingUpdateNotification(
  appointmentId: string,
  event: Exclude<ViewingNotifyEvent, 'requested'>,
): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return
    await fetch('/api/viewings/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ appointmentId, event }),
    })
  } catch {
    // Notification fan-out is best-effort; the appointment is the record.
  }
}

export async function confirmViewing(id: string): Promise<void> {
  await transitionViewing(id, 'CONFIRMED')
}

export async function checkInViewing(id: string): Promise<void> {
  await transitionViewing(id, 'CHECKED_IN')
}

export async function completeViewing(id: string): Promise<void> {
  await transitionViewing(id, 'COMPLETED')
}

export async function markViewingNoShow(id: string): Promise<void> {
  await transitionViewing(id, 'NO_SHOW')
}

export interface SaveViewingFeedbackResult {
  /** False only pre-migration: decision/rating/comment saved, structured part pending. */
  structuredSaved: boolean
}

/**
 * Saves post-viewing feedback. The update is restricted to COMPLETED /
 * DONE rows (the database trigger and RLS enforce the same), so feedback
 * cannot be attached to a viewing that has not happened. Pre-migration
 * grace: if the Phase 53 columns are absent, the legacy fields are saved
 * and the caller is told the structured part is pending — never silently
 * dropped, never reported as saved.
 */
export async function saveViewingFeedback(
  id: string,
  input: {
    rating: number | null
    feedback: string
    wouldProceed: boolean
    notes?: string
    structured?: StructuredViewingFeedback
  },
): Promise<SaveViewingFeedbackResult> {
  if (typeof input.wouldProceed !== 'boolean' || (input.rating !== null && (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5))) {
    throw new Error('Alege o decizie și o evaluare validă.')
  }
  const structured = input.structured
    ? validateStructuredFeedback(input.structured)
    : undefined
  const legacy = {
    rating: input.rating,
    feedback: input.feedback.trim() || null,
    would_proceed: input.wouldProceed,
    ...(input.notes !== undefined ? { notes: input.notes.trim() || null } : {}),
    updated_at: new Date().toISOString(),
  }
  const run = (payload: Record<string, unknown>) => supabase
    .from('appointments')
    .update(payload)
    .eq('id', id)
    .in('status', ['COMPLETED', 'DONE'])
    .select('id')
    .maybeSingle()
  let result = await run(
    structured ? { ...legacy, ...structuredFeedbackColumns(structured) } : legacy,
  )
  let structuredSaved = Boolean(structured)
  if (result.error && structured && isStructuredFeedbackMissingError(result.error)) {
    result = await run(legacy)
    structuredSaved = false
  }
  if (result.error) throw new Error(result.error.message)
  if (!result.data) throw new Error('Decizia nu a fost salvată. Verifică dacă vizionarea este finalizată și dacă mai ai acces la ea.')
  return { structuredSaved: structured ? structuredSaved : true }
}
