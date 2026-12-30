import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  hashTenantShareToken,
  isTenantProfileMissingError,
  isTenantShareTokenFormat,
  normalizeSharedTenantProfile,
  type SharedTenantEntry,
  type SharedTenantProfileRow,
} from '@/lib/tenant-profile'

/**
 * Server read for a shared tenant profile link (Phase 44). The raw
 * token from the URL is hashed here and only the hash reaches the
 * RPC, matching how it is stored. Every failure — malformed token,
 * unknown/revoked/expired link, sharing off, migration not applied —
 * returns null so the page shows one neutral inactive state and
 * cannot be used to probe which case applies.
 */
export async function getSharedTenantProfileServer(
  token: string,
): Promise<{ entries: SharedTenantEntry[] } | null> {
  if (!isSupabaseConfigured || !isTenantShareTokenFormat(token)) return null
  const tokenHash = await hashTenantShareToken(token)
  const { data, error } = await supabase.rpc('shared_tenant_profile', {
    p_token_hash: tokenHash,
  })
  if (error) {
    if (!isTenantProfileMissingError(error)) {
      console.warn('Shared tenant profile unavailable:', error.message)
    }
    return null
  }
  const row = Array.isArray(data) ? (data[0] as SharedTenantProfileRow | undefined) : undefined
  if (!row) return null
  return normalizeSharedTenantProfile(row)
}
