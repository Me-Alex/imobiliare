import { NextRequest, NextResponse } from 'next/server'
import { emailDeliveryState } from '@/lib/alert-delivery'
import { ensureAlertTables } from '@/lib/alert-runner'
import { getSafeDb } from '@/lib/edge-db'
import { localeFromDisplayPreferences, type Locale } from '@/lib/i18n'
import { isOptedOut } from '@/lib/notification-preferences'
import { notify } from '@/lib/notifications'
import { requireAuthenticatedAccount, type AuthenticatedAccount } from '@/lib/server-admin-auth'
import { isShortlistSchemaMissingError } from '@/lib/shortlist-sync'
import {
  DIGEST_KIND,
  DIGEST_ROW_BOUND,
  computeWeeklyDigest,
  digestDedupeKey,
  digestEmailCopy,
  digestSendDecision,
  digestSummaryLine,
  type DigestNotificationRow,
  type WeeklyDigest,
} from '@/lib/weekly-digest'

export const dynamic = 'force-dynamic'

/**
 * Weekly digest (Phase 12). Authenticated, own-account only.
 *
 * GET: computed view over the caller's recorded AlertNotification rows
 * for the last 7 days (generated on visit — no scheduler is configured,
 * and the response says so). POST: send that digest to the caller's own
 * email via the existing sender, at most once per ISO week, deduped by
 * the recorded digest row's UNIQUE dedupeKey. Unconfigured email is
 * recorded SKIPPED_NOT_CONFIGURED; an empty digest is neither sent nor
 * recorded. The weeklyDigest profile toggle is read from the caller's
 * own profile row (RLS), not the opt-out RPC whose whitelist predates
 * the key.
 *
 * Locale (Phase 38): the caller's account preference
 * (display_preferences.locale, default Romanian) drives the summary
 * and email copy; the payload states it (`locale`, `localeSource`).
 * Recorded item copy keeps its creation language.
 */

type Db = NonNullable<Awaited<ReturnType<typeof getSafeDb>>>

/** Explicit row shape for public.profiles (never inferred). */
interface ProfilePreferencesRow {
  notification_preferences: unknown
  display_preferences: unknown
}

/** Explicit row shape for public.saved_searches (never inferred). */
interface SavedSearchIdRow {
  id: string
}

interface DigestContext {
  digest: WeeklyDigest
  /** null = could not be read (labelled unavailable, never shown as 0). */
  activePriceAlerts: number | null
  savedSearchesInAccount: number | null
  savedSearchesState: 'ok' | 'migration_pending' | 'error'
  /** 'unknown' when the profile row could not be read. */
  preference: 'on' | 'off' | 'unknown'
  /** Account-stored locale; Romanian when unreadable/absent. */
  locale: Locale
  emailConfigured: boolean
  /** Recorded digest for this ISO week, if any. */
  recordedThisWeek: { emailStatus: string; createdAt: string } | null
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value)
}

async function loadDigest(
  account: AuthenticatedAccount,
  db: Db,
  now: Date,
): Promise<DigestContext> {
  await ensureAlertTables(db)
  const email = account.email

  const rows = await db.alertNotification.findMany({
    where: { email },
    orderBy: { createdAt: 'desc' },
    take: DIGEST_ROW_BOUND,
  })
  const digestRows: DigestNotificationRow[] = rows.map((row: (typeof rows)[number]) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    message: row.message,
    propertySlug: row.propertySlug,
    readAt: row.readAt == null ? null : iso(row.readAt),
    createdAt: iso(row.createdAt),
  }))
  const digest = computeWeeklyDigest(digestRows, now, rows.length >= DIGEST_ROW_BOUND)

  let activePriceAlerts: number | null = null
  try {
    const alerts = await db.priceAlert.findMany({ where: { email }, take: 200 })
    activePriceAlerts = alerts.filter(
      (row: { active: unknown }) => row.active === true || (row.active as unknown) === 1,
    ).length
  } catch {
    activePriceAlerts = null
  }

  let savedSearchesInAccount: number | null = null
  let savedSearchesState: DigestContext['savedSearchesState'] = 'ok'
  try {
    const { data, error } = await account.client
      .from('saved_searches')
      .select('id')
      .eq('user_id', account.userId)
      .limit(200)
    if (error) {
      savedSearchesState = isShortlistSchemaMissingError(error) ? 'migration_pending' : 'error'
    } else {
      savedSearchesInAccount = ((data ?? []) as SavedSearchIdRow[]).length
    }
  } catch {
    savedSearchesState = 'error'
  }

  let preference: DigestContext['preference'] = 'unknown'
  let locale: Locale = 'ro'
  try {
    const { data, error } = await account.client
      .from('profiles')
      .select('notification_preferences,display_preferences')
      .eq('id', account.userId)
      .maybeSingle()
    if (!error && data) {
      const row = data as ProfilePreferencesRow
      preference = isOptedOut(row.notification_preferences, 'weeklyDigest') ? 'off' : 'on'
      locale = localeFromDisplayPreferences(row.display_preferences)
    }
  } catch {
    preference = 'unknown'
  }

  let recordedThisWeek: DigestContext['recordedThisWeek'] = null
  const existing = await db.alertNotification.findUnique({
    where: { dedupeKey: digestDedupeKey(email, now) },
  })
  if (existing) {
    recordedThisWeek = { emailStatus: existing.emailStatus, createdAt: iso(existing.createdAt) }
  }

  return {
    digest,
    activePriceAlerts,
    savedSearchesInAccount,
    savedSearchesState,
    preference,
    locale,
    emailConfigured: emailDeliveryState(process.env).configured,
    recordedThisWeek,
  }
}

function contextPayload(context: DigestContext) {
  return {
    digest: context.digest,
    summary: digestSummaryLine(context.digest, context.locale),
    basis: {
      source: 'recorded_notifications',
      rowsConsidered: context.digest.rowsConsidered,
      rowBound: DIGEST_ROW_BOUND,
      truncated: context.digest.truncated,
      activePriceAlerts: context.activePriceAlerts,
      savedSearchesInAccount: context.savedSearchesInAccount,
      savedSearchesState: context.savedSearchesState,
    },
    preference: context.preference,
    locale: context.locale,
    // Account-stored (display_preferences.locale), never browser state:
    // server senders cannot read browser storage.
    localeSource: 'account' as const,
    emailConfigured: context.emailConfigured,
    recordedThisWeek: context.recordedThisWeek,
    // No cron/scheduler wiring exists for the digest; generation is
    // on-visit and sending is user-requested. Never claim otherwise.
    scheduler: 'not_configured' as const,
    generation: 'on_visit' as const,
  }
}

export async function GET(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if ('response' in account) return account.response
  if (!account.email) {
    return NextResponse.json({ error: 'Contul nu are o adresă de email validă.' }, { status: 422 })
  }
  const db = await getSafeDb()
  if (!db) {
    return NextResponse.json(
      { error: 'Serviciul de notificări nu este disponibil.' },
      { status: 503 },
    )
  }
  try {
    const context = await loadDigest(account, db, new Date())
    return NextResponse.json(contextPayload(context), {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('Weekly digest load error:', error)
    return NextResponse.json({ error: 'Eroare la generarea rezumatului.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if ('response' in account) return account.response
  if (!account.email) {
    return NextResponse.json({ error: 'Contul nu are o adresă de email validă.' }, { status: 422 })
  }
  const db = await getSafeDb()
  if (!db) {
    return NextResponse.json(
      { error: 'Serviciul de notificări nu este disponibil.' },
      { status: 503 },
    )
  }

  try {
    const now = new Date()
    const context = await loadDigest(account, db, now)
    const decision = digestSendDecision({
      total: context.digest.total,
      optedOut: context.preference === 'off',
      alreadyRecorded: context.recordedThisWeek != null,
      emailConfigured: context.emailConfigured,
    })

    if (decision === 'opted_out' || decision === 'already_recorded_this_week' || decision === 'empty') {
      return NextResponse.json(
        { status: decision, ...contextPayload(context) },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const copy = digestEmailCopy(context.digest, process.env.NEXT_PUBLIC_SITE_URL || '', context.locale)
    let notificationId: string
    try {
      const created = await db.alertNotification.create({
        data: {
          email: account.email,
          userId: account.userId,
          alertId: DIGEST_KIND,
          propertyId: '',
          propertySlug: '',
          kind: DIGEST_KIND,
          title: copy.subject,
          message: digestSummaryLine(context.digest, context.locale),
          dedupeKey: digestDedupeKey(account.email, now),
          emailStatus:
            decision === 'record_skipped_not_configured' ? 'SKIPPED_NOT_CONFIGURED' : 'PENDING',
          emailError:
            decision === 'record_skipped_not_configured'
              ? 'Email provider not configured'
              : null,
        },
      })
      notificationId = created.id
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/unique|constraint/i.test(message)) {
        // Concurrent/previous run already recorded this week's digest.
        return NextResponse.json(
          { status: 'already_recorded_this_week', ...contextPayload(context) },
          { headers: { 'Cache-Control': 'no-store' } },
        )
      }
      throw error
    }

    if (decision === 'record_skipped_not_configured') {
      return NextResponse.json(
        {
          status: 'skipped_not_configured',
          emailStatus: 'SKIPPED_NOT_CONFIGURED',
          ...contextPayload(context),
        },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const result = await notify({
      channel: 'email',
      to: account.email,
      subject: copy.subject,
      body: copy.body,
      template: DIGEST_KIND,
      metadata: { windowStart: context.digest.windowStart, windowEnd: context.digest.windowEnd },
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
    } catch (error) {
      console.error('[digest] email status update failed:', error)
    }

    return NextResponse.json(
      {
        status: emailStatus === 'SENT' ? 'sent' : emailStatus.toLowerCase(),
        emailStatus,
        ...contextPayload(context),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('Weekly digest send error:', error)
    return NextResponse.json({ error: 'Eroare la trimiterea rezumatului.' }, { status: 500 })
  }
}
