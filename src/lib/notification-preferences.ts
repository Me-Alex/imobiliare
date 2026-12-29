/**
 * Notification preferences (Phase 7 slice 8).
 *
 * The profile toggles used to be saved but read by no sender — turning
 * "Schimbări de preț" off changed nothing. Now the three remaining
 * toggles map to real senders:
 * - priceAlerts    → price_drop alert notifications
 * - newProperties  → new_listing / new_match alert + saved-search matches
 * - viewingUpdates → viewing-request fan-out to agents
 * - weeklyDigest   → Phase 12 digest email (on-visit generation,
 *   user-requested send; no automatic weekly schedule exists yet, and
 *   the profile copy says so)
 * (Weekly newsletter / special offers toggles were removed: no such
 * sender exists, so promising the choice was fake.)
 *
 * Senders run server-side across users, but profiles RLS is own/admin
 * only, so the check goes through the security-definer RPC
 * `notification_opted_out(email, key)` (migration 20261229040000).
 * Pre-migration grace: a missing RPC means "not opted out" — exactly
 * the previous behaviour, never a silent suppression.
 *
 * `weeklyDigest` is deliberately NOT checked through that RPC (its
 * whitelist predates the key and would always answer false): the
 * digest send is user-requested, so the route reads the caller's own
 * profile row under RLS. A future cross-user scheduler must either
 * extend the RPC whitelist (a migration then) or read preferences via
 * the service role, as the saved-search runner already does.
 */

export type NotificationPreferenceKey =
  | 'newProperties'
  | 'priceAlerts'
  | 'viewingUpdates'
  | 'weeklyDigest'

export const NOTIFICATION_PREFERENCE_KEYS: readonly NotificationPreferenceKey[] = [
  'newProperties',
  'priceAlerts',
  'viewingUpdates',
  'weeklyDigest',
]

/** Which toggle governs an alert/saved-search match kind. */
export function preferenceKeyForMatchKind(
  kind: string,
): NotificationPreferenceKey {
  return kind === 'price_drop' ? 'priceAlerts' : 'newProperties'
}

/** Pure check over a stored preferences object. Default is opted in. */
export function isOptedOut(
  preferences: unknown,
  key: NotificationPreferenceKey,
): boolean {
  if (!preferences || typeof preferences !== 'object') return false
  return (preferences as Record<string, unknown>)[key] === false
}

interface RpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
}

/**
 * Server-side opt-out check by recipient email. Any RPC failure
 * (including the pre-migration missing-function error) returns false:
 * grace preserves prior delivery behaviour rather than guessing.
 */
export async function isEmailOptedOut(
  client: RpcClient,
  email: string,
  key: NotificationPreferenceKey,
): Promise<boolean> {
  try {
    const { data, error } = await client.rpc('notification_opted_out', {
      p_email: email.toLowerCase(),
      p_key: key,
    })
    if (error) return false
    return data === true
  } catch {
    return false
  }
}
