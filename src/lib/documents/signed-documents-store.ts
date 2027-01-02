import type { AuthenticatedActor } from '@/lib/sb-d1/auth'
import { resolveSbStore, type SbStore } from '@/lib/sb-d1/store'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import type { D1Database } from '@/lib/db-d1'
import {
  EIDAS_SES_CONSENT_TEXT,
  getInteractiveTemplate,
  renderCanonicalDocumentText,
  type InteractiveDocumentKind,
  type SignerPartyRole,
} from './interactive-templates'
import { computeCanonicalDocumentHash, computeDocumentProgress } from './validation'
import { generateSignedDocumentPdf, type PdfSignatureRecord } from './signed-pdf'

export type SignedDocumentStatus = 'DRAFT' | 'AWAITING_SIGNATURE' | 'PARTIALLY_SIGNED' | 'SIGNED'

export interface RequiredSignerEntry {
  role: SignerPartyRole
  label: string
  userId?: string | null
  email?: string | null
  name?: string | null
}

export interface SignedDocumentRecord {
  id: string
  kind: InteractiveDocumentKind
  title: string
  documentNumber: string
  status: SignedDocumentStatus
  createdBy: string
  viewingId: string | null
  propertyId: string | null
  fieldValues: Record<string, string>
  renderedText: string
  contentSha256: string | null
  pdfStoragePath: string | null
  requiredSigners: RequiredSignerEntry[]
  createdAt: string
  updatedAt: string
  lockedAt: string | null
}

export interface DocumentSignatureRow {
  id: string
  documentId: string
  signerUserId: string
  signerRole: SignerPartyRole
  signerName: string
  signerEmail: string
  signerPlace: string
  signatureMethod: 'DRAWN' | 'TYPED'
  signatureDataUrl: string | null
  signatureTypedText: string | null
  consentAccepted: boolean
  consentText: string
  documentSha256: string
  ipAddress: string
  userAgent: string
  signedAt: string
}

export interface SignedDocumentsStore {
  ensureInitialized(): Promise<void>
  listDocumentsForActor(actor: AuthenticatedActor): Promise<SignedDocumentRecord[]>
  getDocumentById(id: string): Promise<SignedDocumentRecord | null>
  saveDocument(doc: SignedDocumentRecord): Promise<SignedDocumentRecord>
  listSignatures(documentId: string): Promise<DocumentSignatureRow[]>
  addSignature(sig: DocumentSignatureRow): Promise<DocumentSignatureRow>
}

export function canAccessSignedDocument(actor: AuthenticatedActor | null, doc: SignedDocumentRecord): boolean {
  if (!actor || !actor.isActive) return false
  if (actor.role === 'ADMIN' || actor.role === 'AGENT') return true
  if (doc.createdBy === actor.user.id) return true
  const actorEmail = actor.user.email.toLowerCase()
  return doc.requiredSigners.some(
    (s) => s.userId === actor.user.id || (s.email && s.email.toLowerCase() === actorEmail),
  )
}

export function canActorSignRole(
  actor: AuthenticatedActor,
  doc: SignedDocumentRecord,
  role: SignerPartyRole,
): boolean {
  if (!actor.isActive) return false
  if (role === 'AGENT') return actor.role === 'AGENT' || actor.role === 'ADMIN'
  if (actor.role === 'ADMIN') return true
  if (doc.createdBy === actor.user.id && (role === 'CLIENT' || role === 'OWNER')) return true
  const actorEmail = actor.user.email.toLowerCase()
  return doc.requiredSigners.some(
    (s) => s.role === role && (s.userId === actor.user.id || (s.email && s.email.toLowerCase() === actorEmail)),
  )
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function mapDocRow(row: Record<string, unknown>): SignedDocumentRecord {
  return {
    id: String(row.id),
    kind: String(row.kind) as InteractiveDocumentKind,
    title: String(row.title),
    documentNumber: String(row.document_number),
    status: String(row.status) as SignedDocumentStatus,
    createdBy: String(row.created_by),
    viewingId: row.viewing_id ? String(row.viewing_id) : null,
    propertyId: row.property_id ? String(row.property_id) : null,
    fieldValues: parseJson<Record<string, string>>(row.field_values_json, {}),
    renderedText: String(row.rendered_text || ''),
    contentSha256: row.content_sha256 ? String(row.content_sha256) : null,
    pdfStoragePath: row.pdf_storage_path ? String(row.pdf_storage_path) : null,
    requiredSigners: parseJson<RequiredSignerEntry[]>(row.required_signers_json, []),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lockedAt: row.locked_at ? String(row.locked_at) : null,
  }
}

function mapSigRow(row: Record<string, unknown>): DocumentSignatureRow {
  return {
    id: String(row.id),
    documentId: String(row.document_id),
    signerUserId: String(row.signer_user_id),
    signerRole: String(row.signer_role) as SignerPartyRole,
    signerName: String(row.signer_name),
    signerEmail: String(row.signer_email),
    signerPlace: String(row.signer_place || 'București'),
    signatureMethod: String(row.signature_method) === 'DRAWN' ? 'DRAWN' : 'TYPED',
    signatureDataUrl: row.signature_data_url ? String(row.signature_data_url) : null,
    signatureTypedText: row.signature_typed_text ? String(row.signature_typed_text) : null,
    consentAccepted: Boolean(row.consent_accepted),
    consentText: String(row.consent_text || EIDAS_SES_CONSENT_TEXT),
    documentSha256: String(row.document_sha256),
    ipAddress: String(row.ip_address || 'unknown'),
    userAgent: String(row.user_agent || ''),
    signedAt: String(row.signed_at),
  }
}

export class D1SignedDocumentsStore implements SignedDocumentsStore {
  private initialized = false

  constructor(private readonly d1: D1Database) {}

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return
    await this.d1.prepare(`
      CREATE TABLE IF NOT EXISTS signed_documents (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        document_number TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'DRAFT',
        created_by TEXT NOT NULL,
        viewing_id TEXT,
        property_id TEXT,
        field_values_json TEXT NOT NULL DEFAULT '{}',
        rendered_text TEXT NOT NULL DEFAULT '',
        content_sha256 TEXT,
        pdf_storage_path TEXT,
        required_signers_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        locked_at TEXT
      )
    `).run()
    await this.d1.prepare(`
      CREATE TABLE IF NOT EXISTS document_signatures (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        signer_user_id TEXT NOT NULL,
        signer_role TEXT NOT NULL,
        signer_name TEXT NOT NULL,
        signer_email TEXT NOT NULL,
        signer_place TEXT NOT NULL DEFAULT 'București',
        signature_method TEXT NOT NULL,
        signature_data_url TEXT,
        signature_typed_text TEXT,
        consent_accepted INTEGER NOT NULL DEFAULT 1,
        consent_text TEXT NOT NULL,
        document_sha256 TEXT NOT NULL,
        ip_address TEXT NOT NULL DEFAULT 'unknown',
        user_agent TEXT NOT NULL DEFAULT '',
        signed_at TEXT NOT NULL
      )
    `).run()
    await this.d1.prepare('CREATE INDEX IF NOT EXISTS idx_signed_documents_creator ON signed_documents (created_by, updated_at)').run()
    await this.d1.prepare('CREATE INDEX IF NOT EXISTS idx_document_signatures_doc ON document_signatures (document_id, signed_at)').run()
    this.initialized = true
  }

  async listDocumentsForActor(actor: AuthenticatedActor): Promise<SignedDocumentRecord[]> {
    await this.ensureInitialized()
    const res = await this.d1
      .prepare('SELECT * FROM signed_documents ORDER BY updated_at DESC LIMIT 100')
      .all<{ results?: Record<string, unknown>[] }>()
    return (res.results ?? []).map(mapDocRow).filter((d) => canAccessSignedDocument(actor, d))
  }

  async getDocumentById(id: string): Promise<SignedDocumentRecord | null> {
    await this.ensureInitialized()
    const row = await this.d1
      .prepare('SELECT * FROM signed_documents WHERE id = ?1 LIMIT 1')
      .bind(id)
      .first<Record<string, unknown>>()
    return row ? mapDocRow(row) : null
  }

  async saveDocument(doc: SignedDocumentRecord): Promise<SignedDocumentRecord> {
    await this.ensureInitialized()
    await this.d1
      .prepare(`
        INSERT INTO signed_documents (
          id, kind, title, document_number, status, created_by, viewing_id, property_id,
          field_values_json, rendered_text, content_sha256, pdf_storage_path,
          required_signers_json, created_at, updated_at, locked_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          status = excluded.status,
          viewing_id = excluded.viewing_id,
          property_id = excluded.property_id,
          field_values_json = excluded.field_values_json,
          rendered_text = excluded.rendered_text,
          content_sha256 = excluded.content_sha256,
          pdf_storage_path = excluded.pdf_storage_path,
          required_signers_json = excluded.required_signers_json,
          updated_at = excluded.updated_at,
          locked_at = excluded.locked_at
      `)
      .bind(
        doc.id,
        doc.kind,
        doc.title,
        doc.documentNumber,
        doc.status,
        doc.createdBy,
        doc.viewingId,
        doc.propertyId,
        JSON.stringify(doc.fieldValues),
        doc.renderedText,
        doc.contentSha256,
        doc.pdfStoragePath,
        JSON.stringify(doc.requiredSigners),
        doc.createdAt,
        doc.updatedAt,
        doc.lockedAt,
      )
      .run()
    return doc
  }

  async listSignatures(documentId: string): Promise<DocumentSignatureRow[]> {
    await this.ensureInitialized()
    const res = await this.d1
      .prepare('SELECT * FROM document_signatures WHERE document_id = ?1 ORDER BY signed_at ASC')
      .bind(documentId)
      .all<{ results?: Record<string, unknown>[] }>()
    return (res.results ?? []).map(mapSigRow)
  }

  async addSignature(sig: DocumentSignatureRow): Promise<DocumentSignatureRow> {
    await this.ensureInitialized()
    await this.d1
      .prepare(`
        INSERT INTO document_signatures (
          id, document_id, signer_user_id, signer_role, signer_name, signer_email, signer_place,
          signature_method, signature_data_url, signature_typed_text, consent_accepted,
          consent_text, document_sha256, ip_address, user_agent, signed_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
      `)
      .bind(
        sig.id,
        sig.documentId,
        sig.signerUserId,
        sig.signerRole,
        sig.signerName,
        sig.signerEmail,
        sig.signerPlace,
        sig.signatureMethod,
        sig.signatureDataUrl,
        sig.signatureTypedText,
        sig.consentAccepted ? 1 : 0,
        sig.consentText,
        sig.documentSha256,
        sig.ipAddress,
        sig.userAgent,
        sig.signedAt,
      )
      .run()
    return sig
  }
}

export class MemorySignedDocumentsStore implements SignedDocumentsStore {
  private readonly docs = new Map<string, SignedDocumentRecord>()
  private readonly sigs = new Map<string, DocumentSignatureRow[]>()

  async ensureInitialized(): Promise<void> {}

  async listDocumentsForActor(actor: AuthenticatedActor): Promise<SignedDocumentRecord[]> {
    return Array.from(this.docs.values())
      .filter((d) => canAccessSignedDocument(actor, d))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async getDocumentById(id: string): Promise<SignedDocumentRecord | null> {
    return this.docs.get(id) ?? null
  }

  async saveDocument(doc: SignedDocumentRecord): Promise<SignedDocumentRecord> {
    this.docs.set(doc.id, { ...doc })
    return doc
  }

  async listSignatures(documentId: string): Promise<DocumentSignatureRow[]> {
    return [...(this.sigs.get(documentId) ?? [])]
  }

  async addSignature(sig: DocumentSignatureRow): Promise<DocumentSignatureRow> {
    const list = this.sigs.get(sig.documentId) ?? []
    list.push({ ...sig })
    this.sigs.set(sig.documentId, list)
    return sig
  }
}

let cachedMemoryDocStore: MemorySignedDocumentsStore | null = null

async function getD1Binding(): Promise<D1Database | null> {
  try {
    const ctx = await getCloudflareContext({ async: true })
    const db = (ctx?.env as { DB?: D1Database } | undefined)?.DB
    if (db && typeof db.prepare === 'function') return db
  } catch {
    // non-Cloudflare test/dev environment
  }
  return null
}

export async function resolveSignedDocumentsStore(): Promise<SignedDocumentsStore> {
  const d1 = await getD1Binding()
  if (d1) return new D1SignedDocumentsStore(d1)
  if (!cachedMemoryDocStore) cachedMemoryDocStore = new MemorySignedDocumentsStore()
  return cachedMemoryDocStore
}

export function generateDocumentNumber(): string {
  const year = new Date().getUTCFullYear()
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()
  return `HQS-${year}-${rand}`
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export async function loadPdfFontsFromOrigin(origin: string): Promise<{ regular: Uint8Array; bold: Uint8Array } | null> {
  try {
    const [regRes, boldRes] = await Promise.all([
      fetch(`${origin}/fonts/documents/NotoSans-Regular.ttf`),
      fetch(`${origin}/fonts/documents/NotoSans-Bold.ttf`),
    ])
    if (!regRes.ok || !boldRes.ok) return null
    const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()])
    return { regular: new Uint8Array(regBuf), bold: new Uint8Array(boldBuf) }
  } catch {
    return null
  }
}

export async function signInteractiveDocument(params: {
  docStore: SignedDocumentsStore
  sbStore?: SbStore
  actor: AuthenticatedActor
  documentId: string
  signerRole: SignerPartyRole
  signerName: string
  signerPlace: string
  signatureMethod: 'DRAWN' | 'TYPED'
  signatureDataUrl?: string | null
  signatureTypedText?: string | null
  consentAccepted: boolean
  ipAddress: string
  userAgent: string
  origin?: string
}): Promise<{ ok: true; document: SignedDocumentRecord; signature: DocumentSignatureRow; signatures: DocumentSignatureRow[] } | { ok: false; status: number; error: string }> {
  const doc = await params.docStore.getDocumentById(params.documentId)
  if (!doc) return { ok: false, status: 404, error: 'Documentul nu a fost găsit.' }
  if (!canAccessSignedDocument(params.actor, doc)) return { ok: false, status: 403, error: 'Nu ai acces la acest document.' }
  if (!canActorSignRole(params.actor, doc, params.signerRole)) {
    return { ok: false, status: 403, error: 'Nu ești autorizat să semnezi pentru acest rol.' }
  }

  const template = getInteractiveTemplate(doc.kind)
  if (!template) return { ok: false, status: 400, error: 'Șablon document invalid.' }

  if (!params.consentAccepted) {
    return { ok: false, status: 400, error: 'Trebuie să bifezi consimțământul pentru semnătura electronică simplă (eIDAS SES).' }
  }
  if (!params.signerName.trim()) {
    return { ok: false, status: 400, error: 'Numele semnatarului este obligatoriu.' }
  }
  if (params.signatureMethod === 'DRAWN' && (!params.signatureDataUrl || !params.signatureDataUrl.startsWith('data:image/png;base64,'))) {
    return { ok: false, status: 400, error: 'Desenează semnătura înainte de confirmare.' }
  }
  if (params.signatureMethod === 'TYPED' && !(params.signatureTypedText || params.signerName).trim()) {
    return { ok: false, status: 400, error: 'Introdu semnătura tipărită.' }
  }

  const progress = computeDocumentProgress(template.fields, doc.fieldValues)
  if (!progress.isValid) {
    const firstErr = Object.values(progress.errors)[0] || 'Completează toate câmpurile obligatorii înainte de semnare.'
    return { ok: false, status: 422, error: firstErr }
  }

  const existingSigs = await params.docStore.listSignatures(doc.id)
  if (existingSigs.some((s) => s.signerRole === params.signerRole)) {
    return { ok: false, status: 409, error: 'Această parte a semnat deja documentul.' }
  }

  const nowIso = new Date().toISOString()
  const renderedText = doc.lockedAt && doc.renderedText
    ? doc.renderedText
    : renderCanonicalDocumentText(template, doc.documentNumber, doc.fieldValues)
  const contentSha256 = doc.contentSha256 || (await computeCanonicalDocumentHash({
    documentNumber: doc.documentNumber,
    kind: doc.kind,
    title: doc.title,
    renderedText,
    fieldValues: doc.fieldValues,
  }))

  const signature: DocumentSignatureRow = {
    id: crypto.randomUUID(),
    documentId: doc.id,
    signerUserId: params.actor.user.id,
    signerRole: params.signerRole,
    signerName: params.signerName.trim(),
    signerEmail: params.actor.user.email,
    signerPlace: params.signerPlace.trim() || 'București',
    signatureMethod: params.signatureMethod,
    signatureDataUrl: params.signatureMethod === 'DRAWN' ? (params.signatureDataUrl ?? null) : null,
    signatureTypedText: params.signatureMethod === 'TYPED' ? (params.signatureTypedText || params.signerName).trim() : null,
    consentAccepted: true,
    consentText: EIDAS_SES_CONSENT_TEXT,
    documentSha256: contentSha256,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    signedAt: nowIso,
  }

  await params.docStore.addSignature(signature)
  const allSigs = [...existingSigs, signature]
  const signedRoles = new Set(allSigs.map((s) => s.signerRole))
  const allRequiredSigned = doc.requiredSigners.every((req) => signedRoles.has(req.role))
  const nextStatus: SignedDocumentStatus = allRequiredSigned ? 'SIGNED' : 'PARTIALLY_SIGNED'

  const pdfStoragePath = doc.pdfStoragePath || `${doc.createdBy}/signed/${doc.id}.pdf`
  const updatedDoc: SignedDocumentRecord = {
    ...doc,
    status: nextStatus,
    renderedText,
    contentSha256,
    pdfStoragePath,
    lockedAt: doc.lockedAt || nowIso,
    updatedAt: nowIso,
  }
  await params.docStore.saveDocument(updatedDoc)

  // Generate & store locked signed PDF in private client-documents bucket
  try {
    const sbStore = params.sbStore ?? (await resolveSbStore())
    const fonts = params.origin ? await loadPdfFontsFromOrigin(params.origin) : null
    const pdfBytes = await generateSignedDocumentPdf({
      documentNumber: updatedDoc.documentNumber,
      title: updatedDoc.title,
      status: updatedDoc.status,
      template,
      fieldValues: updatedDoc.fieldValues,
      contentSha256,
      lockedAt: updatedDoc.lockedAt,
      signatures: allSigs.map((s): PdfSignatureRecord => ({
        signerRole: s.signerRole,
        signerName: s.signerName,
        signerEmail: s.signerEmail,
        signerPlace: s.signerPlace,
        signatureMethod: s.signatureMethod,
        signatureDataUrl: s.signatureDataUrl,
        signatureTypedText: s.signatureTypedText,
        signedAt: s.signedAt,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        documentSha256: s.documentSha256,
      })),
      fonts,
    })
    await sbStore.putStorageObject({
      bucket: 'client-documents',
      path: pdfStoragePath,
      content_type: 'application/pdf',
      data_base64: bytesToBase64(pdfBytes),
      byte_size: pdfBytes.byteLength,
      created_at: nowIso,
    })
  } catch {
    // PDF will still be generated on-demand via GET /api/documents/[id]/pdf
  }

  return { ok: true, document: updatedDoc, signature, signatures: allSigs }
}
