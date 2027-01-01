import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  hashItineraryToken,
  isItineraryShareMissingError,
  isItineraryTokenFormat,
  parseItinerarySnapshot,
  type ItinerarySnapshot,
} from '@/lib/viewing-itinerary-share'

/**
 * Server read for a shared viewing itinerary (Phase 114). The raw
 * token is hashed here; only the hash reaches the RPC. Every failure
 * — malformed, unknown, revoked, expired, migration not applied —
 * returns null so the page shows one neutral inactive state.
 */
export async function getSharedItineraryServer(
  token: string,
): Promise<{ snapshot: ItinerarySnapshot; expiresAt: string } | null> {
  if (!isSupabaseConfigured || !isItineraryTokenFormat(token)) return null
  const tokenHash = await hashItineraryToken(token)
  const { data, error } = await supabase.rpc('shared_viewing_itinerary', {
    p_token_hash: tokenHash,
  })
  if (error) {
    if (!isItineraryShareMissingError(error)) {
      console.warn('Shared itinerary unavailable:', error.message)
    }
    return null
  }
  const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined
  if (!row) return null
  const snapshot = parseItinerarySnapshot(row.snapshot)
  if (!snapshot) return null
  return {
    snapshot,
    expiresAt: typeof row.expires_at === 'string' ? row.expires_at : '',
  }
}
