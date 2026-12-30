import { createServiceRoleSupabaseClient, isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  hashDocumentShareToken,
  isDocumentShareTokenFormat,
  isDocumentVaultMissingError,
  normalizeSharedDocument,
  type SharedDocument,
  type SharedDocumentRow,
} from '@/lib/document-vault'

/**
 * Server read for a shared document link (Phase 55). The raw token is
 * hashed here and only the hash reaches the RPC, matching how it is
 * stored. The RPC enforces expiry + revocation in SQL and returns
 * metadata only — never the storage path, owner id or signers. Every
 * failure (malformed, unknown, expired, revoked, migration pending)
 * returns null so the page shows one neutral inactive state.
 */
export async function getSharedDocumentServer(
  token: string,
): Promise<SharedDocument | null> {
  if (!isSupabaseConfigured || !isDocumentShareTokenFormat(token)) return null
  const tokenHash = await hashDocumentShareToken(token)
  const { data, error } = await supabase.rpc('shared_document', {
    p_token_hash: tokenHash,
  })
  if (error) {
    if (!isDocumentVaultMissingError(error)) {
      console.warn('Shared document unavailable:', error.message)
    }
    return null
  }
  const row = Array.isArray(data) ? (data[0] as SharedDocumentRow | undefined) : undefined
  if (!row) return null
  return normalizeSharedDocument(row)
}

/**
 * File delivery needs the service-role client to mint a 120-second
 * signed URL after re-validating the share (the bucket stays private;
 * anon has no Storage access). When the secret is not configured the
 * share page says so honestly instead of offering a dead button.
 */
export function isDocumentShareDownloadConfigured(): boolean {
  return createServiceRoleSupabaseClient() !== null
}
