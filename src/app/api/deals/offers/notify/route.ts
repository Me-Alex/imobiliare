import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { emailDeliveryState } from '@/lib/alert-delivery'
import { ensureAlertTables } from '@/lib/alert-runner'
import {
  dealMessageNotificationRecipients,
  resolveDealParticipants,
  type DealRoomParticipantSource,
} from '@/lib/deal-messages'
import { getSafeDb } from '@/lib/edge-db'
import { notify } from '@/lib/notifications'
import {
  emailPreferenceKey,
  isEmailOptedOut,
} from '@/lib/notification-preferences'
import { dealOfferDedupeKey, dealOfferNotificationCopy } from '@/lib/offer-workflow'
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
  offerId: z.string().uuid().optional(),
})

/** Only fresh offer changes fan out; replays of old ids are a no-op. */
const NOTIFY_WINDOW_MS = 10 * 60 * 1000

interface OfferNotifyRow {
  id: string
  deal_id: string | null
  user_id: string | null
  created_by: string | null
  client_email: string | null
  offer_kind: string
  status: string
  submitted_at: string | null
  created_at: string
  updated_at: string | null
}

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
 * Offer-change notification fan-out (Phase 25), mirroring the
 * deal-message route: the offer itself is written by the client under
 * Supabase RLS / the transition RPC, and this route verifies with the
 * caller's own JWT that the offer exists in this deal and is fresh,
 * that the caller is a participant of the room, then notifies the
 * other participants. Without `offerId` (fresh submission) it resolves
 * the caller's newest offer in the deal. Dedupe is the UNIQUE
 * dedupeKey per (offer, status, email), so retries never double-notify
 * and a later decision on the same offer notifies separately.
 *
 * Amounts and conditions never leave the dossier: copy only says the
 * negotiation changed. Email honesty is the slice-3 one —
 * SKIPPED_NOT_CONFIGURED unless Resend is fully configured, SENT only
 * on provider success.
 */
export async function POST(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if ('response' in account) return account.response

  // Phase 97: per-account quota on the notification fan-out a sender
  // can trigger (message/offer rows are RLS inserts; see
  // docs/abuse-quotas.md for the honest scope).
  const limit = await checkGlobalRateLimit(request, quotaOptions('deal-offer-notify', account.userId))
  if (limit.limited) return rateLimitResponse(limit, quotaExceededMessage('deal-offer-notify'))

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
  const { dealId, offerId } = parsed.data

  const offerQuery = account.client
    .from('property_offers')
    .select('id,deal_id,user_id,created_by,client_email,offer_kind,status,submitted_at,created_at,updated_at')
    .eq('deal_id', dealId)
  const offerResult = offerId
    ? await offerQuery.eq('id', offerId).maybeSingle()
    : await offerQuery
        .eq('created_by', account.userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
  if (offerResult.error) {
    return NextResponse.json({ error: 'Verificarea ofertei a eșuat.' }, { status: 503 })
  }
  const offer = (offerResult.data ?? null) as unknown as OfferNotifyRow | null
  if (!offer) {
    return NextResponse.json({ error: 'Oferta nu a fost găsită.' }, { status: 404 })
  }
  // Freshness: submission time for a new offer, update time for a
  // decision on an existing one.
  const changedAt = Date.parse(
    offer.status === 'SUBMITTED'
      ? offer.submitted_at || offer.created_at
      : offer.updated_at || offer.created_at,
  )
  if (!Number.isFinite(changedAt) || Date.now() - changedAt > NOTIFY_WINDOW_MS) {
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
  // Participant-only: a caller outside the room cannot trigger fan-out
  // for it, even if an RLS read let them see the offer row.
  if (!participants.some(participant => participant.profileId === account.userId)) {
    return NextResponse.json({ error: 'Oferta nu a fost găsită.' }, { status: 404 })
  }
  const recipients = dealMessageNotificationRecipients(participants, account.userId)
  // The offer row carries the client's recorded email; use it when the
  // client has no participant profile email on the room record.
  const clientEmail = offer.client_email?.trim().toLowerCase()
  if (
    clientEmail
    && offer.user_id
    && offer.user_id !== account.userId
    && !recipients.some(recipient => recipient.email === clientEmail)
  ) {
    recipients.push({ profileId: offer.user_id, email: clientEmail, role: 'CLIENT' })
  }
  if (recipients.length === 0) {
    return NextResponse.json({ status: 'no_recipients', notified: 0 })
  }

  const db = await getSafeDb()
  if (!db) {
    return NextResponse.json({ status: 'notification_store_unavailable', notified: 0 })
  }

  const property = relationOne(room.properties)
  const propertyTitle = property?.title || room.title
  const copy = dealOfferNotificationCopy({
    offerKind: offer.offer_kind,
    status: offer.status,
    propertyTitle,
  })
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
      // Phase 37: recipient's 'dealOffers' toggle (+ email column).
      // Pre-migration grace: the RPC whitelist does not know these
      // keys yet and answers not-opted-out, the previous behaviour.
      if (await isEmailOptedOut(account.client, recipient.email, 'dealOffers')) {
        optedOutSkipped += 1
        continue
      }
      const emailOptedOut = await isEmailOptedOut(
        account.client,
        recipient.email,
        emailPreferenceKey('dealOffers'),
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
            // alertId carries the deal id for kind='deal_offer'; the
            // notifications API turns it into the case-file link.
            alertId: dealId,
            propertyId: room.property_id,
            propertySlug: property?.slug || '',
            kind: 'deal_offer',
            title: copy.title,
            message: copy.message,
            dedupeKey: dealOfferDedupeKey(offer.id, offer.status, recipient.email),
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
        console.error('[deal-offers] notification insert failed')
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
        template: 'deal_offer',
        metadata: { dealId, offerId: offer.id, status: offer.status },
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
        console.error('[deal-offers] email status update failed')
      }
    }
  } catch {
    console.error('[deal-offers] notification fan-out failed')
    return NextResponse.json({ status: 'error', notified })
  }

  return NextResponse.json({ status: 'ok', notified, alreadyNotified, optedOutSkipped, quietHoursSkipped })
}
