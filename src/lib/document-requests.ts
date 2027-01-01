/**
 * Document request from client (Phase 108).
 *
 * Inventory: deal_document_requirements already existed with
 * template additions by agent/admin and member-only reads, but the
 * assigned client/owner could not respond at all (update RLS is
 * staff-only): no upload against a specific request, no "I cannot
 * provide this" answer, no agent review decision, and no ad-hoc
 * specific request beyond templates. Document linking happened
 * only via a type-mapping sync trigger for known document types.
 *
 * Flow: agent creates a specific request (label, instructions,
 * responsible party, due date) → assigned party uploads a file
 * and/or answers with a note, or declines with a reason → agent
 * reviews (approve / reject / needs info, reason required for the
 * last two). Status is tracked on the requirement row; every step
 * writes a deal event. Privacy: requirement + response note are
 * visible to deal members only (existing RLS); the uploaded file
 * goes to the private client-documents bucket with AGENT
 * visibility, owned by the uploader, linked only when the document
 * belongs to the responder (enforced in the RPC).
 *
 * Pre-migration grace: creating a template/custom request works
 * (existing insert RLS); respond/review RPCs are absent and the UI
 * says the response flow is not yet activated — never fake-saved.
 */

import { supabase } from '@/lib/supabase'
import { DOCUMENT_BUCKET } from '@/lib/viewing-documents-shared'
import type { DealRequirement, DealRoom } from '@/lib/transaction-workspace-core'

export const DOCUMENT_REQUEST_HONESTY =
  'Cererea și răspunsul sunt vizibile doar participanților din dosar. '
  + 'Fișierul încărcat rămâne în spațiul privat de documente și este '
  + 'vizibil agenției pentru verificare; nu este publicat.'

export const REQUIREMENT_STATUS_LABELS: Record<string, string> = {
  REQUIRED: 'Solicitat, în așteptare',
  UPLOADED: 'Încărcat, de verificat',
  UNDER_REVIEW: 'În verificare',
  NEEDS_INFO: 'Necesită completări',
  DECLINED: 'Clientul nu îl poate furniza',
  APPROVED: 'Aprobat',
  REJECTED: 'Respins, de corectat',
  WAIVED: 'Renunțat de agenție',
}

export type DocumentRespondAction = 'UPLOADED' | 'DECLINED' | 'NOTE'
export type DocumentReviewAction = 'APPROVED' | 'REJECTED' | 'NEEDS_INFO' | 'WAIVED'

const RESPONDABLE_STATUSES = ['REQUIRED', 'NEEDS_INFO', 'REJECTED', 'DECLINED']
const REVIEWABLE_STATUSES = ['UPLOADED', 'UNDER_REVIEW', 'DECLINED', 'REQUIRED', 'NEEDS_INFO']

/** Who may respond: the assigned party, or the room party matching
 *  the responsible role when nobody specific is assigned. Mirrors
 *  the RPC; the database decides. */
export function canRespondToRequirement(
  requirement: Pick<DealRequirement, 'assigned_to' | 'responsible_role' | 'status'>,
  room: Pick<DealRoom, 'primary_client_id' | 'owner_id' | 'agent_id'>,
  userId: string,
): boolean {
  if (!RESPONDABLE_STATUSES.includes(requirement.status)) return false
  if (requirement.assigned_to) return requirement.assigned_to === userId
  if (requirement.responsible_role === 'CLIENT') return room.primary_client_id === userId
  if (requirement.responsible_role === 'OWNER') return room.owner_id === userId
  return false
}

export function canReviewRequirement(
  requirement: Pick<DealRequirement, 'status'>,
  room: Pick<DealRoom, 'agent_id'>,
  userId: string,
  role: string,
): boolean {
  if (!REVIEWABLE_STATUSES.includes(requirement.status)) return false
  return role === 'ADMIN' || room.agent_id === userId
}

export interface CustomDocumentRequestInput {
  label: string
  instructions: string
  responsibleRole: 'CLIENT' | 'OWNER'
  dueAt: string | null
}

export type CustomRequestValidation =
  | { ok: true; documentType: string }
  | { ok: false; error: string }

/** Validate an ad-hoc request and derive its unique-per-deal type. */
export function validateCustomDocumentRequest(
  input: CustomDocumentRequestInput,
  existingTypes: readonly string[],
  suffix: string,
): CustomRequestValidation {
  const label = input.label.trim()
  if (label.length < 3 || label.length > 180) {
    return { ok: false, error: 'Denumirea documentului trebuie să aibă între 3 și 180 de caractere.' }
  }
  if (input.instructions.trim().length > 2000) {
    return { ok: false, error: 'Instrucțiunile pot avea cel mult 2000 de caractere.' }
  }
  if (input.dueAt && !Number.isFinite(Date.parse(input.dueAt))) {
    return { ok: false, error: 'Termenul ales nu este valid.' }
  }
  const slug = label
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'document'
  const cleanSuffix = suffix.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 8)
  const documentType = `custom_${slug}_${cleanSuffix}`
  if (existingTypes.includes(documentType)) {
    return { ok: false, error: 'Există deja o cerere identică în dosar. Reîncarcă dosarul.' }
  }
  return { ok: true, documentType }
}

export function validateDocumentResponse(
  action: DocumentRespondAction,
  note: string,
  hasFile: boolean,
): string | null {
  if (action === 'UPLOADED' && !hasFile) return 'Alege fișierul de încărcat.'
  if (action === 'DECLINED' && note.trim().length < 3) {
    return 'Explică pe scurt de ce nu poți furniza documentul.'
  }
  if (action === 'NOTE' && note.trim().length < 3) return 'Scrie răspunsul tău.'
  if (note.trim().length > 2000) return 'Răspunsul poate avea cel mult 2000 de caractere.'
  return null
}

export function validateDocumentReview(
  action: DocumentReviewAction,
  note: string,
): string | null {
  if ((action === 'REJECTED' || action === 'NEEDS_INFO') && note.trim().length < 3) {
    return 'Explicația este obligatorie pentru respingere sau completări.'
  }
  if (note.trim().length > 2000) return 'Nota poate avea cel mult 2000 de caractere.'
  return null
}

function rpcMissing(error: { code?: string; message: string }): boolean {
  return error.code === 'PGRST202' || error.code === '42883'
    || /could not find the function|does not exist/i.test(error.message)
}

const NOT_ACTIVATED =
  'Fluxul de răspuns la cererile de documente nu este încă activat în baza de date. Nimic nu a fost salvat.'

/** Agent/admin: create a specific request in the dosar. */
export async function createDocumentRequest(input: {
  room: DealRoom
  requestedBy: string
  request: CustomDocumentRequestInput
}): Promise<void> {
  const validation = validateCustomDocumentRequest(
    input.request,
    (input.room.deal_document_requirements ?? []).map((item) => item.document_type),
    crypto.randomUUID(),
  )
  if (!validation.ok) throw new Error(validation.error)
  const assignedTo = input.request.responsibleRole === 'CLIENT'
    ? input.room.primary_client_id ?? null
    : input.room.owner_id ?? null
  const { error } = await supabase.from('deal_document_requirements').insert({
    deal_id: input.room.id,
    document_type: validation.documentType,
    label: input.request.label.trim(),
    responsible_role: input.request.responsibleRole,
    assigned_to: assignedTo,
    requested_by: input.requestedBy,
    status: 'REQUIRED',
    due_at: input.request.dueAt,
    notes: input.request.instructions.trim() || null,
  })
  if (error) throw new Error(error.message)
}

function sanitizeFileName(value: string): string {
  const cleaned = value.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-')
  return cleaned.replace(/^[-.]+|[-.]+$/g, '').slice(0, 120) || 'document'
}

async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Assigned party: upload a file into the private bucket as their
 * own client_document, then record the response via RPC (which
 * verifies ownership before linking). If the RPC is not yet
 * activated, the uploaded file is removed again — no orphan claim.
 */
export async function respondToDocumentRequest(input: {
  requirement: DealRequirement
  room: DealRoom
  userId: string
  action: DocumentRespondAction
  note: string
  file?: File | null
}): Promise<void> {
  const invalid = validateDocumentResponse(input.action, input.note, Boolean(input.file))
  if (invalid) throw new Error(invalid)

  let documentId: string | null = null
  let storagePath: string | null = null
  if (input.action === 'UPLOADED' && input.file) {
    documentId = crypto.randomUUID()
    storagePath = `${input.userId}/document-requests/${documentId}-${sanitizeFileName(input.file.name)}`
    const { error: uploadError } = await supabase.storage
      .from(DOCUMENT_BUCKET)
      .upload(storagePath, input.file, {
        cacheControl: '3600',
        contentType: input.file.type || 'application/octet-stream',
        upsert: false,
      })
    if (uploadError) throw new Error(uploadError.message)
    const { error: insertError } = await supabase.from('client_documents').insert({
      id: documentId,
      user_id: input.userId,
      appointment_id: null,
      property_id: input.room.property_id,
      title: input.requirement.label,
      type: 'other',
      status: 'UPLOADED',
      visibility: 'AGENT',
      storage_bucket: DOCUMENT_BUCKET,
      storage_path: storagePath,
      file_name: input.file.name,
      mime_type: input.file.type || 'application/octet-stream',
      byte_size: input.file.size,
      checksum: await sha256(input.file),
      version: 1,
      uploaded_by: input.userId,
      signature_requirement: 'SIMPLE',
      jurisdiction: 'RO',
    })
    if (insertError) {
      await supabase.storage.from(DOCUMENT_BUCKET).remove([storagePath])
      throw new Error(insertError.message)
    }
  }

  const { error } = await supabase.rpc('respond_to_document_request', {
    p_requirement_id: input.requirement.id,
    p_action: input.action,
    p_note: input.note.trim() || null,
    p_document_id: documentId,
  })
  if (error) {
    if (documentId && storagePath) {
      await supabase.from('client_documents').delete().eq('id', documentId)
      await supabase.storage.from(DOCUMENT_BUCKET).remove([storagePath])
    }
    throw new Error(rpcMissing(error) ? NOT_ACTIVATED : error.message)
  }
}

/** Agent/admin review decision on a response. */
export async function reviewDocumentRequest(input: {
  requirementId: string
  action: DocumentReviewAction
  note: string
}): Promise<void> {
  const invalid = validateDocumentReview(input.action, input.note)
  if (invalid) throw new Error(invalid)
  const { error } = await supabase.rpc('review_document_request', {
    p_requirement_id: input.requirementId,
    p_action: input.action,
    p_note: input.note.trim() || null,
  })
  if (error) throw new Error(rpcMissing(error) ? NOT_ACTIVATED : error.message)
}
