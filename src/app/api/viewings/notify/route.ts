import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { emailDeliveryState } from '@/lib/alert-delivery'
import { ensureAlertTables } from '@/lib/alert-runner'
import { getSafeDb } from '@/lib/edge-db'
import { notify } from '@/lib/notifications'
import { emailPreferenceKey, isEmailOptedOut } from '@/lib/notification-preferences'
import {
  emailSuppressionDecision,
  fetchQuietHoursEnabled,
  suppressionRecord,
} from '@/lib/quiet-hours'
import { requireAuthenticatedAccount } from '@/lib/server-admin-auth'
import { isAvailabilityMissingError } from '@/lib/viewing-availability'
import {
  isViewingNotifyEvent, viewingEventMatchesStatus, viewingNotifyDedupeKey,
  type ViewingNotifyEvent,
} from '@/lib/viewing-reschedule'

export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  appointmentId: z.string().uuid(),
  // Phase 106: cancel/reschedule fan-out shares this route; absent =
  // the original new-request event (back-compatible).
  event: z.enum(['requested', 'rescheduled', 'cancelled']).optional(),
})

/** Only fresh requests fan out; replays of old ids are a no-op. */
const NOTIFY_WINDOW_MS = 10 * 60 * 1000

interface AppointmentNotifyRow {
  id: string
  client_id: string | null
  client_email: string | null
  property_id: string | null
  property_title: string | null
  staff_reference: string | null
  staff_name: string | null
  status: string
  start_at: string | null
  created_at: string
  updated_at: string | null
}

function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /unique|constraint/i.test(message)
}

/**
 * New viewing-request notification fan-out (Phase 7 slice 7).
 *
 * The appointment is inserted by the client under Supabase RLS. This
 * route verifies with the caller's own JWT that the appointment is
 * theirs, fresh and still PENDING, then resolves agent emails via
 * the viewing_notify_recipients RPC (emails never reach the client:
 * the named agent, or every active agent for a request-mode booking).
 * Dedupe is the UNIQUE dedupeKey per (appointment, email). Email
 * follows slice-3 honesty — SKIPPED_NOT_CONFIGURED unless Resend is
 * fully configured, SENT only on provider success. Pre-migration
 * the RPC is missing and this honestly reports unavailable.
 */
export async function POST(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if ('response' in account) return account.response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Date invalide.' }, { status: 400 })
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Date invalide.' }, { status: 400 })
  }
  const { appointmentId } = parsed.data
  const event: ViewingNotifyEvent = isViewingNotifyEvent(parsed.data.event)
    ? parsed.data.event
    : 'requested'

  const appointmentResult = await account.client
    .from('appointments')
    .select('id,client_id,client_email,property_id,property_title,staff_reference,staff_name,status,start_at,created_at,updated_at')
    .eq('id', appointmentId)
    .maybeSingle()
  if (appointmentResult.error) {
    return NextResponse.json({ error: 'Verificarea cererii a eșuat.' }, { status: 503 })
  }
  const appointment = (appointmentResult.data ?? null) as unknown as AppointmentNotifyRow | null
  if (!appointment) {
    return NextResponse.json({ error: 'Cererea nu a fost găsită.' }, { status: 404 })
  }
  // Actor: the owning client, or agency staff (verified from the
  // caller's own profile row). Anyone else who can merely read the
  // row under RLS (e.g. the property owner) cannot trigger fan-out.
  let actor: 'client' | 'agency' | null = null
  if (appointment.client_id === account.userId) {
    actor = 'client'
  } else if (event !== 'requested') {
    const profileResult = await account.client
      .from('profiles')
      .select('role')
      .eq('id', account.userId)
      .maybeSingle()
    const role = (profileResult.data as { role?: string } | null)?.role
    if (role === 'AGENT' || role === 'ADMIN') actor = 'agency'
  }
  if (!actor) {
    return NextResponse.json({ error: 'Cererea nu a fost găsită.' }, { status: 404 })
  }
  // Freshness + stored-state match: replays and claims the database
  // does not show are no-ops, never notifications.
  const referenceAt = Date.parse(
    event === 'requested' ? appointment.created_at : (appointment.updated_at ?? ''),
  )
  if (!Number.isFinite(referenceAt) || Date.now() - referenceAt > NOTIFY_WINDOW_MS) {
    return NextResponse.json({ status: 'stale', notified: 0 })
  }
  if (!viewingEventMatchesStatus(event, appointment.status)) {
    return NextResponse.json({ status: 'state_mismatch', notified: 0 })
  }

  let recipients: string[] = []
  if (actor === 'agency') {
    // Staff changed it: notify the client at the address on the row
    // (server-side only; never returned to the caller).
    recipients = appointment.client_email ? [appointment.client_email] : []
  } else {
    const recipientsResult = await account.client.rpc('viewing_notify_recipients', {
      p_appointment_id: appointmentId,
    })
    if (recipientsResult.error) {
      if (isAvailabilityMissingError(recipientsResult.error)) {
        return NextResponse.json({ status: 'unavailable', notified: 0 })
      }
      return NextResponse.json({ error: 'Destinatarii nu au putut fi verificați.' }, { status: 503 })
    }
    recipients = ((recipientsResult.data ?? []) as Array<{ email: string }>)
      .map((row) => row.email)
      .filter(Boolean)
  }
  if (recipients.length === 0) {
    return NextResponse.json({ status: 'no_recipients', notified: 0 })
  }

  const db = await getSafeDb()
  if (!db) {
    return NextResponse.json({ status: 'notification_store_unavailable', notified: 0 })
  }

  const propertyTitle = appointment.property_title || 'o proprietate'
  const title = event === 'requested'
    ? 'Cerere nouă de vizionare'
    : event === 'rescheduled' ? 'Vizionare reprogramată' : 'Vizionare anulată'
  const message = event === 'requested'
    ? appointment.staff_reference
      ? `Un client a cerut o vizionare pentru ${propertyTitle}. Cererea așteaptă confirmarea ta.`
      : `Un client a cerut o vizionare pentru ${propertyTitle}, fără agent alocat. Cererea așteaptă confirmare.`
    : event === 'rescheduled'
      ? actor === 'client'
        ? `Clientul a reprogramat vizionarea pentru ${propertyTitle}. Noul interval așteaptă reconfirmarea agenției.`
        : `Agenția a reprogramat vizionarea pentru ${propertyTitle}. Verifică noul interval în contul tău.`
      : actor === 'client'
        ? `Clientul a anulat vizionarea pentru ${propertyTitle}. Intervalul a fost eliberat.`
        : `Agenția a anulat vizionarea pentru ${propertyTitle}. Motivul este consemnat în contul tău.`
  const emailConfigured = emailDeliveryState(process.env).configured
  const siteBase = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')
  const viewingsUrl = siteBase ? `${siteBase}/cont/vizionari` : '/cont/vizionari'

  let notified = 0
  let alreadyNotified = 0
  let optedOutSkipped = 0
  let quietHoursSkipped = 0
  try {
    await ensureAlertTables(db)
    for (const email of recipients) {
      // Agent's own "Programările mele" toggle (slice 8); grace when
      // the opt-out RPC migration is not applied yet.
      if (await isEmailOptedOut(account.client, email, 'viewingUpdates')) {
        optedOutSkipped += 1
        continue
      }
      const emailOptedOut = await isEmailOptedOut(
        account.client,
        email,
        emailPreferenceKey('viewingUpdates'),
      )
      // Phase 96: quiet hours suppress only the email (in-app row
      // stays); pre-migration RPC grace = off, prior behaviour.
      const decision = emailSuppressionDecision({
        emailOptedOut,
        quietHoursEnabled: await fetchQuietHoursEnabled(account.client, email),
        emailConfigured,
        now: new Date(),
      })
      const record = suppressionRecord(decision)
      let notificationId: string
      try {
        const created = await db.alertNotification.create({
          data: {
            email,
            userId: null,
            // alertId carries the appointment id for kind='viewing_request'.
            alertId: appointment.id,
            propertyId: appointment.property_id ?? '',
            propertySlug: '',
            kind: event === 'requested' ? 'viewing_request' : 'viewing_update',
            title,
            message,
            dedupeKey: event === 'requested'
              ? `viewing:${appointment.id}:${email.toLowerCase()}`
              : viewingNotifyDedupeKey(
                appointment.id, event, appointment.updated_at ?? '', email,
              ),
            emailStatus: record.emailStatus,
            emailError: record.emailError,
          },
        })
        notificationId = created.id
        notified += 1
      } catch (error) {
        if (isUniqueViolation(error)) {
          alreadyNotified += 1
          continue
        }
        console.error('[viewings] notification insert failed')
        continue
      }

      if (decision !== 'send') { if (decision === 'skipped_quiet_hours') quietHoursSkipped += 1; continue }
      const result = await notify({
        channel: 'email',
        to: email,
        subject: title,
        body: [
          message,
          '',
          `Deschide vizionările: ${viewingsUrl}`,
          '',
          actor === 'agency'
            ? 'Primești acest email pentru că ai o programare la HQS Imobiliare.'
            : 'Primești acest email pentru că ești agent HQS Imobiliare.',
        ].join('\n'),
        template: event === 'requested' ? 'viewing_request' : 'viewing_update',
        metadata: { appointmentId: appointment.id, event },
      })
      const emailStatus =
        result.status === 'SENT'
          ? 'SENT'
          : result.status === 'SKIPPED'
            ? 'SKIPPED_NOT_CONFIGURED'
            : 'FAILED'
      try {
        await db.alertNotification.update({
          where: { id: notificationId },
          data: { emailStatus, emailError: result.error ?? null },
        })
      } catch {
        console.error('[viewings] email status update failed')
      }
    }
  } catch {
    console.error('[viewings] notification fan-out failed')
    return NextResponse.json({ status: 'error', notified })
  }

  return NextResponse.json({ status: 'ok', notified, alreadyNotified, optedOutSkipped, quietHoursSkipped })
}
