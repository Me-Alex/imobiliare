/**
 * Document vault depth — Phase 55, pure logic.
 *
 * Data reality (inventoried 2026-12-30): the vault is
 * `public.client_documents` (owner `user_id`, appointment, type/status/
 * visibility, private Storage bucket, checksum, signers + audit events,
 * `retention_until`/`fiscal_registration_due_at`). Before this phase it
 * had NO validity-expiry column, uploads always wrote `version: 1` with
 * no link to a replaced document, and there was no document sharing at
 * all (only 120-second signed URLs for authenticated participants).
 * `src/lib/documents/expiration.ts` invents default expiries by kind
 * (48h/30d/90d) and is not wired to any surface — this module never
 * invents an expiry: a document without a recorded `expires_at` is
 * "necunoscută", not "valid".
 *
 * Honesty rules:
 * - Expiry is owner-declared (the date printed on the act, e.g. an ID
 *   card or a fiscal certificate). The platform does not verify it and
 *   labels it as declared.
 * - Version history contains only real records linked by
 *   `supersedes_document_id`; unlinked older uploads stay separate
 *   documents, never retro-fitted into a chain.
 * - Sharing is a scoped bearer link pinned to ONE document version,
 *   with a mandatory expiry (max 30 days) and revocation. Only the
 *   SHA-256 hash of the token is stored; the raw token is shown once.
 *   Anyone holding the link can open that one document until it
 *   expires or is revoked — the UI says exactly that.
 */

import type { ViewingDocument } from '@/lib/types'

export const DOCUMENT_EXPIRY_HONESTY =
  'Data de expirare este declarată de proprietarul documentului (de exemplu data tipărită pe act). Platforma nu o verifică. Fără o dată înregistrată, valabilitatea este necunoscută — nu presupune că documentul este valabil.'

export const DOCUMENT_SHARE_HONESTY =
  'Linkul de partajare este un link-purtător: oricine îl are poate deschide exact această versiune a documentului, fără cont, până la expirare sau revocare. Trimite-l doar persoanei vizate și revocă-l când nu mai este nevoie de el.'

/** "Expiring soon" window for the vault summary. */
export const EXPIRING_SOON_DAYS = 30

export type DocumentExpiryState = 'expired' | 'expiring' | 'valid' | 'unknown'

export interface DocumentExpiry {
  state: DocumentExpiryState
  /** Recorded expiry instant, or null when unknown (never invented). */
  expiresAt: string | null
  /** Whole days until expiry (negative when past), null when unknown. */
  daysRemaining: number | null
  label: string
}

const DAY_MS = 24 * 60 * 60 * 1000

export function documentExpiry(
  expiresAt: string | null | undefined,
  now: Date = new Date(),
): DocumentExpiry {
  const parsed = expiresAt ? new Date(expiresAt) : null
  if (!parsed || !Number.isFinite(parsed.getTime())) {
    return {
      state: 'unknown',
      expiresAt: null,
      daysRemaining: null,
      label: 'Valabilitate necunoscută (fără dată înregistrată)',
    }
  }
  const daysRemaining = Math.ceil((parsed.getTime() - now.getTime()) / DAY_MS)
  const dateLabel = parsed.toLocaleDateString('ro-RO', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Bucharest',
  })
  if (parsed.getTime() <= now.getTime()) {
    return {
      state: 'expired',
      expiresAt: parsed.toISOString(),
      daysRemaining,
      label: `Expirat la ${dateLabel} (dată declarată)`,
    }
  }
  if (daysRemaining <= EXPIRING_SOON_DAYS) {
    return {
      state: 'expiring',
      expiresAt: parsed.toISOString(),
      daysRemaining,
      label: `Expiră la ${dateLabel} (${daysRemaining} ${daysRemaining === 1 ? 'zi' : 'zile'}, dată declarată)`,
    }
  }
  return {
    state: 'valid',
    expiresAt: parsed.toISOString(),
    daysRemaining,
    label: `Valabil până la ${dateLabel} (dată declarată)`,
  }
}

export interface VaultExpirySummary {
  expired: number
  expiring: number
  valid: number
  unknown: number
}

/** Counts over current (non-superseded) documents only. */
export function summarizeVaultExpiry(
  documents: readonly Pick<ViewingDocument, 'expiresAt' | 'status'>[],
  now: Date = new Date(),
): VaultExpirySummary {
  const summary: VaultExpirySummary = { expired: 0, expiring: 0, valid: 0, unknown: 0 }
  for (const document of documents) {
    if (document.status === 'SUPERSEDED') continue
    summary[documentExpiry(document.expiresAt, now).state] += 1
  }
  return summary
}

/**
 * Validate an owner-entered expiry date (`YYYY-MM-DD` from a date input,
 * or '' to clear). Returns the ISO instant at end of that Bucharest day
 * (stored as 20:59:59Z = 23:59:59 EEST / 22:59:59 EET, so the labelled
 * date is that day in both seasons; winter expiry flips up to an hour
 * early, never late), null to clear, or an error message. Past dates
 * are allowed: an
 * already-expired act is a real state, recorded honestly.
 */
export function parseDocumentExpiryInput(
  value: string,
): { expiresAt: string | null } | { error: string } {
  const trimmed = value.trim()
  if (!trimmed) return { expiresAt: null }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed)
  if (!match) return { error: 'Data de expirare trebuie să fie o dată validă.' }
  const [, year, month, day] = match
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 20, 59, 59))
  if (
    date.getUTCFullYear() !== Number(year)
    || date.getUTCMonth() !== Number(month) - 1
    || date.getUTCDate() !== Number(day)
  ) {
    return { error: 'Data de expirare trebuie să fie o dată validă.' }
  }
  return { expiresAt: date.toISOString() }
}

/** `YYYY-MM-DD` for a date input, from a recorded expiry instant. */
export function expiryInputValue(expiresAt: string | null | undefined): string {
  if (!expiresAt) return ''
  const parsed = new Date(expiresAt)
  if (!Number.isFinite(parsed.getTime())) return ''
  return parsed.toLocaleDateString('en-CA', { timeZone: 'Europe/Bucharest' })
}

// ─── Version chains ──────────────────────────────────────────────────

export interface DocumentVersionChain {
  /** Oldest → newest real records. Length 1 = never replaced. */
  versions: ViewingDocument[]
  /** Newest record (the one a successor would replace). */
  current: ViewingDocument
}

/**
 * Group documents into replacement chains via `supersedesDocumentId`.
 * A link to a document outside the given set (another dossier, deleted)
 * starts its own chain — history is never fabricated to fill the gap.
 * Cycles (impossible through the DB unique index, but cheap to guard)
 * break at the first repeat.
 */
export function buildVersionChains(
  documents: readonly ViewingDocument[],
): DocumentVersionChain[] {
  const byId = new Map(documents.map((document) => [document.id, document]))
  const successorOf = new Map<string, ViewingDocument>()
  for (const document of documents) {
    if (document.supersedesDocumentId && byId.has(document.supersedesDocumentId)) {
      successorOf.set(document.supersedesDocumentId, document)
    }
  }
  const chains: DocumentVersionChain[] = []
  for (const document of documents) {
    const isRoot = !document.supersedesDocumentId || !byId.has(document.supersedesDocumentId)
    if (!isRoot) continue
    const versions: ViewingDocument[] = []
    const seen = new Set<string>()
    let cursor: ViewingDocument | undefined = document
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id)
      versions.push(cursor)
      cursor = successorOf.get(cursor.id)
    }
    const current = versions[versions.length - 1]
    if (current) chains.push({ versions, current })
  }
  return chains
}

/**
 * Only the owner may replace their own unlocked, unsigned document —
 * mirroring the delete guard. Signed/locked documents are immutable
 * records; a correction is a new document, not a new version.
 */
export function canReplaceDocument(
  document: Pick<ViewingDocument, 'userId' | 'lockedAt' | 'status'>,
  currentUserId: string,
): boolean {
  return document.userId === currentUserId
    && !document.lockedAt
    && !['SIGNED', 'PARTIALLY_SIGNED', 'SUPERSEDED'].includes(document.status)
}

// ─── Sharing ─────────────────────────────────────────────────────────

export const DOCUMENT_SHARE_TOKEN_PREFIX = 'hqs_doc_'
const DOCUMENT_SHARE_TOKEN_BYTES = 32
const DOCUMENT_SHARE_TOKEN_PATTERN = /^hqs_doc_[A-Za-z0-9_-]{43}$/

/** Mandatory share lifetimes; there is deliberately no "never expires". */
export const DOCUMENT_SHARE_EXPIRY_DAYS = [1, 7, 30] as const
export type DocumentShareExpiryDays = (typeof DOCUMENT_SHARE_EXPIRY_DAYS)[number]

export function documentShareExpiresAt(
  days: DocumentShareExpiryDays,
  now: Date = new Date(),
): string {
  return new Date(now.getTime() + days * DAY_MS).toISOString()
}

export interface DocumentShare {
  id: string
  documentId: string
  /** Owner's note about who/why, e.g. "Notar — programarea de vineri". */
  label: string
  expiresAt: string
  revokedAt: string | null
  createdAt: string
}

export type DocumentShareState = 'active' | 'expired' | 'revoked'

export function documentShareState(
  share: Pick<DocumentShare, 'expiresAt' | 'revokedAt'>,
  now: Date = new Date(),
): DocumentShareState {
  if (share.revokedAt) return 'revoked'
  const expires = new Date(share.expiresAt).getTime()
  if (!Number.isFinite(expires) || expires <= now.getTime()) return 'expired'
  return 'active'
}

export const DOCUMENT_SHARE_STATE_LABELS: Record<DocumentShareState, string> = {
  active: 'Activ',
  expired: 'Expirat',
  revoked: 'Revocat',
}

/** Explicit row shape from public.document_shares; no inferred types. */
export interface DocumentShareRow {
  id?: unknown
  document_id?: unknown
  label?: unknown
  expires_at?: unknown
  revoked_at?: unknown
  created_at?: unknown
}

export function normalizeDocumentShare(row: DocumentShareRow): DocumentShare | null {
  if (typeof row.id !== 'string' || typeof row.document_id !== 'string') return null
  if (typeof row.expires_at !== 'string') return null
  return {
    id: row.id,
    documentId: row.document_id,
    label: typeof row.label === 'string' ? row.label.slice(0, 120) : '',
    expiresAt: row.expires_at,
    revokedAt: typeof row.revoked_at === 'string' ? row.revoked_at : null,
    createdAt: typeof row.created_at === 'string' ? row.created_at : '',
  }
}

export function isDocumentShareTokenFormat(token: string): boolean {
  return DOCUMENT_SHARE_TOKEN_PATTERN.test(token)
}

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Randomness injectable for tests; default is WebCrypto. */
export function generateDocumentShareToken(
  randomBytes: (length: number) => Uint8Array = (length) =>
    crypto.getRandomValues(new Uint8Array(length)),
): string {
  const bytes = randomBytes(DOCUMENT_SHARE_TOKEN_BYTES)
  if (bytes.length !== DOCUMENT_SHARE_TOKEN_BYTES) {
    throw new Error('Document share token needs exactly 32 random bytes.')
  }
  return DOCUMENT_SHARE_TOKEN_PREFIX + base64Url(bytes)
}

/** SHA-256 hex of the raw token — the only form ever stored. */
export async function hashDocumentShareToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function documentSharePath(token: string): string {
  return `/document-partajat/${token}`
}

/** Metadata the share RPC may return — never storage paths or owner ids. */
export interface SharedDocument {
  title: string
  docType: string
  fileName: string
  byteSize: number
  version: number
  status: string
  /** Owner-declared document expiry, null = unknown. */
  documentExpiresAt: string | null
  /** When this link stops working (always set). */
  shareExpiresAt: string
}

export interface SharedDocumentRow {
  title?: unknown
  doc_type?: unknown
  file_name?: unknown
  byte_size?: unknown
  version?: unknown
  status?: unknown
  document_expires_at?: unknown
  share_expires_at?: unknown
}

export function normalizeSharedDocument(row: SharedDocumentRow): SharedDocument | null {
  if (typeof row.title !== 'string' || typeof row.share_expires_at !== 'string') return null
  return {
    title: row.title,
    docType: typeof row.doc_type === 'string' ? row.doc_type : 'other',
    fileName: typeof row.file_name === 'string' ? row.file_name : row.title,
    byteSize: typeof row.byte_size === 'number' ? row.byte_size : 0,
    version: typeof row.version === 'number' && row.version > 0 ? row.version : 1,
    status: typeof row.status === 'string' ? row.status : '',
    documentExpiresAt:
      typeof row.document_expires_at === 'string' ? row.document_expires_at : null,
    shareExpiresAt: row.share_expires_at,
  }
}

/**
 * Phase 55 schema absent (migration 20261230120000 not applied) vs a
 * real failure — drives the pre-migration grace paths.
 */
export function isDocumentVaultMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  const message = typeof record.message === 'string' ? record.message : ''
  return (
    record.code === '42P01'
    || record.code === '42703'
    || record.code === 'PGRST204'
    || record.code === 'PGRST205'
    || record.code === 'PGRST202'
    || record.code === '42883'
    || /expires_at|supersedes_document_id|document_shares|shared_document/.test(message)
  )
}

export const DOCUMENT_VAULT_PENDING_MESSAGE =
  'Funcția de valabilitate/versiuni/partajare nu este încă activată pe server (migrare în așteptare). Documentul rămâne salvat ca până acum.'
