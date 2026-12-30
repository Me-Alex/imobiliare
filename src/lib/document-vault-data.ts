/**
 * Document vault data access — Phase 55.
 *
 * All writes go through the authenticated Supabase client and are
 * bounded by RLS (migration 20261230120000): only the document owner
 * may set the declared expiry, mark their document superseded, or
 * create/revoke a share for it. A BEFORE UPDATE trigger additionally
 * restricts owner updates to `expires_at`/`status`→SUPERSEDED, so the
 * owner policy cannot be used to rewrite a document record.
 *
 * Pre-migration grace: every function detects the missing schema and
 * throws DOCUMENT_VAULT_PENDING_MESSAGE instead of pretending the
 * change was saved. Uploads/list keep working via the legacy paths in
 * viewing-legal-documents.ts.
 */
import { supabase } from '@/lib/supabase'
import {
  DOCUMENT_VAULT_PENDING_MESSAGE,
  documentShareExpiresAt,
  documentSharePath,
  generateDocumentShareToken,
  hashDocumentShareToken,
  isDocumentVaultMissingError,
  normalizeDocumentShare,
  type DocumentShare,
  type DocumentShareExpiryDays,
  type DocumentShareRow,
} from './document-vault'

function vaultError(error: { code?: string; message: string }): Error {
  return new Error(
    isDocumentVaultMissingError(error) ? DOCUMENT_VAULT_PENDING_MESSAGE : error.message,
  )
}

/** Set or clear (null) the owner-declared validity end of a document. */
export async function setDocumentExpiry(
  documentId: string,
  ownerId: string,
  expiresAt: string | null,
): Promise<void> {
  const { data, error } = await supabase
    .from('client_documents')
    .update({ expires_at: expiresAt })
    .eq('id', documentId)
    .eq('user_id', ownerId)
    .select('id')
    .maybeSingle()
  if (error) throw vaultError(error)
  if (!data) {
    throw new Error(
      'Data de expirare nu a fost salvată. Reîncarcă dosarul și verifică că documentul îți aparține și nu este blocat.',
    )
  }
}

/**
 * Mark the replaced document SUPERSEDED after its successor landed.
 * The old record and file stay readable as version history.
 */
export async function markDocumentSuperseded(
  documentId: string,
  ownerId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from('client_documents')
    .update({ status: 'SUPERSEDED' })
    .eq('id', documentId)
    .eq('user_id', ownerId)
    .is('locked_at', null)
    .select('id')
    .maybeSingle()
  if (error) throw vaultError(error)
  if (!data) {
    throw new Error(
      'Versiunea nouă este salvată, dar cea veche nu a putut fi marcată ca înlocuită. Reîncarcă dosarul.',
    )
  }
}

const SHARE_SELECT = 'id, document_id, label, expires_at, revoked_at, created_at'

export async function listDocumentShares(
  documentIds: readonly string[],
): Promise<DocumentShare[]> {
  if (documentIds.length === 0) return []
  const { data, error } = await supabase
    .from('document_shares')
    .select(SHARE_SELECT)
    .in('document_id', [...documentIds])
    .order('created_at', { ascending: false })
  if (error) throw vaultError(error)
  return (data || [])
    .map((row) => normalizeDocumentShare(row as DocumentShareRow))
    .filter((share): share is DocumentShare => share !== null)
}

export interface CreatedDocumentShare {
  share: DocumentShare
  /** Raw bearer link path — shown once, never stored. */
  path: string
}

/**
 * Create a scoped share: pinned to this document version, mandatory
 * expiry (1/7/30 days), hash-only token storage, revocable.
 */
export async function createDocumentShare(input: {
  documentId: string
  ownerId: string
  label: string
  expiryDays: DocumentShareExpiryDays
}): Promise<CreatedDocumentShare> {
  const token = generateDocumentShareToken()
  const { data, error } = await supabase
    .from('document_shares')
    .insert({
      document_id: input.documentId,
      created_by: input.ownerId,
      token_hash: await hashDocumentShareToken(token),
      label: input.label.trim().slice(0, 120),
      expires_at: documentShareExpiresAt(input.expiryDays),
    })
    .select(SHARE_SELECT)
    .single()
  if (error) throw vaultError(error)
  const share = normalizeDocumentShare(data as DocumentShareRow)
  if (!share) throw new Error('Linkul de partajare nu a putut fi creat.')
  return { share, path: documentSharePath(token) }
}

export async function revokeDocumentShare(shareId: string): Promise<void> {
  const { data, error } = await supabase
    .from('document_shares')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', shareId)
    .is('revoked_at', null)
    .select('id')
    .maybeSingle()
  if (error) throw vaultError(error)
  if (!data) {
    throw new Error('Linkul nu a putut fi revocat (poate fi deja revocat). Reîncarcă dosarul.')
  }
}
