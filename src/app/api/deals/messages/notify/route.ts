import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { emailDeliveryState } from '@/lib/alert-delivery'
import { ensureAlertTables } from '@/lib/alert-runner'
import {
  dealMessageDedupeKey,
  dealMessageNotificationCopy,
  dealMessageNotificationRecipients,
  dealMessageSenderLabel,
  isDealMessagesMissingError,
  resolveDealParticipants,
  type DealMessageRow,
  type DealRoomParticipantSource,
} from '@/lib/deal-messages'
import { getSafeDb } from '@/lib/edge-db'
import { notify } from '@/lib/notifications'
import {
  emailPreferenceKey,
  isEmailOptedOut,
} from '@/lib/notification-preferences'
import {
  emailSuppressionDecision,
  fetchQuietHoursEnabled,
  suppressionRecord,
} from '@/lib/quiet-hours'
import { quotaExceededMessage, quotaOptions } from '@/lib/account-quotas'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { requireAuthenticatedAccount } from '@/lib/server-admin-auth'
import { relationOne } from '@/lib/transaction-workspace-core'

export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  dealId: z.string().uuid(),
  messageId: z.string().uuid(),
})

/** Only fresh messages fan out; replays of old ids are a no-op. */
const NOTIFY_WINDOW_MS = 10 * 60 * 1000

interface DealRoomNotifyRow extends DealRoomParticipantSource {
  id: string
  property_id: string
  title: string
  properties?:
    | { title?: string | null; slug?: string | null }
    | Array<{ title?: string | null; slug?: string | null }>
    | null
}

function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /unique|constraint/i.test(message)
}

/**
 * New-deal-message notification fan-out (Phase 5 slice 5).
 *
 * The message itself is inserted by the client under Supabase RLS.
 * This route exists because writing another participant's in-app
 * notification (D1 AlertNotification, slice 3) must not be something a
 * client can do arbitrarily: we verify with the sender's own JWT that
 * the message exists, belongs to the deal, and was sent by the caller
 * (RLS read), then notify the other participants resolved from the
 * room record. Dedupe is the UNIQUE dedupeKey per (message, email),
 * so retries and double-calls never double-notify.
 *
 * The message body never leaves the thread: notification and email
 * copy only say a new message exists in the case file. Email follows
 * slice-3 honesty — SKIPPED_NOT_CONFIGURED unless Resend is fully
 * configured, SENT only on provider success.
 */
export async function POST(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if ('response' in account) return account.response

  // Phase 97: per-account quota on the notification fan-out a sender
  // can trigger (message/offer rows are RLS inserts; see
  // docs/abuse-quotas.md for the honest scope).
  const limit = await checkGlobalRateLimit(request, quotaOptions('deal-message-notify', account.userId))
  if (limit.limited) return rateLimitResponse(limit, quotaExceededMessage('deal-message-notify'))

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
  const { dealId, messageId } = parsed.data

  // Verify under the caller's RLS: message exists in this deal and the
  // caller is its sender. Uniform 404 otherwise (no existence oracle).
  const messageResult = await account.client
    .from('deal_messages')
    .select('id,deal_id,sender_id,sender_role,body,client_message_id,created_at')
    .eq('id', messageId)
    .eq('deal_id', dealId)
    .maybeSingle()
  if (messageResult.error) {
    if (isDealMessagesMissingError(messageResult.error)) {
      return NextResponse.json({ status: 'unavailable', notified: 0 })
    }
    return NextResponse.json({ error: 'Verificarea mesajului a eșuat.' }, { status: 503 })
  }
  const message = (messageResult.data ?? null) as unknown as DealMessageRow | null
  if (!message || message.sender_id !== account.userId) {
    return NextResponse.json({ error: 'Mesajul nu a fost găsit.' }, { status: 404 })
  }
  const createdAt = Date.parse(message.created_at)
  if (!Number.isFinite(createdAt) || Date.now() - createdAt > NOTIFY_WINDOW_MS) {
    return NextResponse.json({ status: 'stale', notified: 0 })
  }

  const roomResult = await account.client
    .from('deal_rooms')
    .select(
      'id,property_id,primary_client_id,owner_id,agent_id,next_step_owner_id,title,' +
        'properties!deal_rooms_property_id_fkey(title,slug),' +
        'deal_participants(profile_id,participant_role,profiles!deal_participants_profile_id_fkey(id,full_name,name,email))',
    )
    .eq('id', dealId)
    .maybeSingle()
  if (roomResult.error || !roomResult.data) {
    return NextResponse.json({ error: 'Dosarul nu a fost găsit.' }, { status: 404 })
  }
  const room = roomResult.data as unknown as DealRoomNotifyRow
  const participants = resolveDealParticipants(room)
  const recipients = dealMessageNotificationRecipients(participants, account.userId)
  if (recipients.length === 0) {
    return NextResponse.json({ status: 'no_recipients', notified: 0 })
  }

  const db = await getSafeDb()
  if (!db) {
    return NextResponse.json({ status: 'notification_store_unavailable', notified: 0 })
  }

  const property = relationOne(room.properties)
  const propertyTitle = property?.title || room.title
  const senderLabel = dealMessageSenderLabel(message, participants, '')
  const copy = dealMessageNotificationCopy({ senderLabel, propertyTitle })
  const emailConfigured = emailDeliveryState(process.env).configured
  const siteBase = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')
  const dealPath = `/cont/tranzactii?deal=${dealId}`
  const dealUrl = siteBase ? `${siteBase}${dealPath}` : dealPath

  let notified = 0
  let alreadyNotified = 0
  let optedOutSkipped = 0
  let quietHoursSkipped = 0
  try {
    await ensureAlertTables(db)
    for (const recipient of recipients) {
      // Phase 37: recipient's 'dealMessages' toggle (+ email column).
      // Pre-migration grace: the RPC whitelist does not know these
      // keys yet and answers not-opted-out, the previous behaviour.
      if (await isEmailOptedOut(account.client, recipient.email, 'dealMessages')) {
        optedOutSkipped += 1
        continue
      }
      const emailOptedOut = await isEmailOptedOut(
        account.client,
        recipient.email,
        emailPreferenceKey('dealMessages'),
      )
      // Phase 96: quiet hours suppress only the email (in-app row
      // stays); pre-migration RPC grace = off, prior behaviour.
      const decision = emailSuppressionDecision({
        emailOptedOut,
        quietHoursEnabled: await fetchQuietHoursEnabled(account.client, recipient.email),
        emailConfigured,
        now: new Date(),
      })
      const record = suppressionRecord(decision)
      let notificationId: string
      try {
        const created = await db.alertNotification.create({
          data: {
            email: recipient.email,
            userId: recipient.profileId,
            // alertId carries the deal id for kind='deal_message'; the
            // notifications API turns it into the case-file link.
            alertId: dealId,
            propertyId: room.property_id,
            propertySlug: property?.slug || '',
            kind: 'deal_message',
            title: copy.title,
            message: copy.message,
            dedupeKey: dealMessageDedupeKey(message.id, recipient.email),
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
        console.error('[deal-messages] notification insert failed')
        continue
      }

      if (decision !== 'send') { if (decision === 'skipped_quiet_hours') quietHoursSkipped += 1; continue }
      const result = await notify({
        channel: 'email',
        to: recipient.email,
        subject: copy.title,
        body: [
          copy.message,
          '',
          `Deschide dosarul: ${dealUrl}`,
          '',
          'Primești acest email pentru că ești participant în acest dosar de tranzacție HQS Imobiliare.',
        ].join('\n'),
        template: 'deal_message',
        metadata: { dealId, messageId: message.id },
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
        console.error('[deal-messages] email status update failed')
      }
    }
  } catch {
    console.error('[deal-messages] notification fan-out failed')
    return NextResponse.json({ status: 'error', notified })
  }

  return NextResponse.json({ status: 'ok', notified, alreadyNotified, optedOutSkipped, quietHoursSkipped })
}
