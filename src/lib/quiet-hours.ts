/**
 * Quiet hours + email suppression decision (Phase 96, retention).
 *
 * Inventory before this phase: notification preferences existed as a
 * category × {in-app, email} matrix (Phase 37) honoured by five
 * senders — price alerts, saved-search alerts (alert-runner.ts),
 * viewing requests, deal messages, deal offers (notify routes) — and
 * the user-requested weekly digest. There were NO quiet hours, and
 * emails carried no manage/unsubscribe footer. Cadence honesty was
 * already real: saved-search modes are runner/visit-only with no
 * daily/weekly promise (saved-searches.ts), and the digest is
 * on-visit/user-requested, at most once a week.
 *
 * Quiet hours here are deliberately simple and honest:
 * - Opt-in toggle `quietHours` in profiles.notification_preferences
 *   (default off; only explicit true enables).
 * - Fixed window 22:00–08:00 Europe/Bucharest. No per-user window
 *   choice is offered, so none is promised in copy.
 * - Effect: the in-app notification row is still created (it is the
 *   dedupe record and stays visible in the account); only the email
 *   is suppressed, recorded as SKIPPED_QUIET_HOURS. There is no
 *   deferral queue, so copy says the email is skipped, not delayed.
 * - Cross-user senders read the toggle through the security-definer
 *   RPC `notification_quiet_hours(email)` (migration
 *   20261231060000, 33rd in queue). Pre-migration grace: a missing
 *   RPC means quiet hours off — exactly the previous behaviour,
 *   never a silent suppression. The saved-search sender reads
 *   profiles via the service role, so it honours the toggle even
 *   before the migration is applied.
 * - Exempt by design: the weekly digest (explicitly user-requested
 *   send) and transactional staff-triggered emails (lead assignment,
 *   offer status, appointment events via notifications.ts helpers),
 *   which have no preference category. Those still carry the
 *   manage-preferences footer added in notifications.ts.
 */

export const QUIET_HOURS_PREFERENCE_KEY = 'quietHours'
export const QUIET_HOURS_START_HOUR = 22
export const QUIET_HOURS_END_HOUR = 8
export const QUIET_HOURS_TIME_ZONE = 'Europe/Bucharest'

export const QUIET_HOURS_COPY = {
  label: 'Ore liniștite (22:00–08:00)',
  labelEn: 'Quiet hours (22:00–08:00)',
  description:
    'Între 22:00 și 08:00 (ora României) nu trimitem emailuri de notificare; notificarea rămâne în cont, iar emailul este omis, nu amânat. Rezumatul cerut manual și emailurile tranzacționale (programări, oferte) nu sunt afectate.',
  descriptionEn:
    'Between 22:00 and 08:00 (Romania time) we send no notification emails; the notification stays in your account and the email is skipped, not delayed. The manually requested digest and transactional emails (appointments, offers) are unaffected.',
} as const

/** Pure check over a stored preferences object. Default off. */
export function isQuietHoursEnabled(preferences: unknown): boolean {
  if (!preferences || typeof preferences !== 'object') return false
  return (
    (preferences as Record<string, unknown>)[QUIET_HOURS_PREFERENCE_KEY] ===
    true
  )
}

/** Hour (0–23) in Europe/Bucharest for an instant. */
export function bucharestHour(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: QUIET_HOURS_TIME_ZONE,
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now)
  const hour = Number(parts.find((part) => part.type === 'hour')?.value)
  return Number.isFinite(hour) ? hour % 24 : now.getUTCHours()
}

/** True when the instant falls in 22:00–08:00 Europe/Bucharest. */
export function isInQuietHours(now: Date): boolean {
  const hour = bucharestHour(now)
  return hour >= QUIET_HOURS_START_HOUR || hour < QUIET_HOURS_END_HOUR
}

export type EmailSuppressionDecision =
  | 'send'
  | 'skipped_opted_out'
  | 'skipped_quiet_hours'
  | 'skipped_not_configured'

/**
 * Single decision every preference-governed sender uses, in priority
 * order: explicit opt-out first, then quiet hours, then provider
 * configuration. Quiet hours only suppress when the recipient opted
 * in AND the send instant is inside the window.
 */
export function emailSuppressionDecision(input: {
  emailOptedOut: boolean
  quietHoursEnabled: boolean
  emailConfigured: boolean
  now: Date
}): EmailSuppressionDecision {
  if (input.emailOptedOut) return 'skipped_opted_out'
  if (input.quietHoursEnabled && isInQuietHours(input.now)) {
    return 'skipped_quiet_hours'
  }
  if (!input.emailConfigured) return 'skipped_not_configured'
  return 'send'
}

/** Stored emailStatus/emailError for a decision at row creation. */
export function suppressionRecord(decision: EmailSuppressionDecision): {
  emailStatus: string
  emailError: string | null
} {
  switch (decision) {
    case 'skipped_opted_out':
      return {
        emailStatus: 'SKIPPED_OPTED_OUT',
        emailError: 'Email disabled in notification preferences',
      }
    case 'skipped_quiet_hours':
      return {
        emailStatus: 'SKIPPED_QUIET_HOURS',
        emailError: 'Email skipped during recipient quiet hours (22:00-08:00 Europe/Bucharest)',
      }
    case 'skipped_not_configured':
      return {
        emailStatus: 'SKIPPED_NOT_CONFIGURED',
        emailError: 'Email provider not configured',
      }
    case 'send':
      return { emailStatus: 'PENDING', emailError: null }
  }
}

interface RpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
}

/**
 * Server-side quiet-hours check by recipient email for cross-user
 * senders. Any RPC failure — including the pre-migration missing
 * function — returns false: grace preserves prior delivery.
 */
export async function fetchQuietHoursEnabled(
  client: RpcClient,
  email: string,
): Promise<boolean> {
  try {
    const { data, error } = await client.rpc('notification_quiet_hours', {
      p_email: email.toLowerCase(),
    })
    if (error) return false
    return data === true
  } catch {
    return false
  }
}
