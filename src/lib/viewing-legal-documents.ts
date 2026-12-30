/**
 * Document CRUD + legal profile/template/context/generation half of the
 * legacy viewing-documents pipeline, split from `viewing-documents.ts`
 * (which re-exports everything here, so existing importers are unchanged).
 * See the deprecation note in `viewing-documents.ts`.
 */
import { getDraftIssues, prepareDraftValues, renderDraftText } from '@/lib/documents/drafting'
import { assertDraftContextCurrent } from '@/lib/documents/draft-context'
import type { User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { getLegalDocumentDefinition, type LegalDocumentKind, type LegalSignatureRequirement } from '@/lib/legal-documents'
import type {
  DocumentEvent,
  DocumentSigner,
  ViewingDocument,
  ViewingDocumentType,
  Vizionare,
} from '@/lib/types'
import { cleanViewingNotesForDocument, DOCUMENT_BUCKET, relationRow } from './viewing-documents-shared'
import { isDocumentVaultMissingError } from './document-vault'

function mapSigner(row: Record<string, unknown>): DocumentSigner {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    role: String(row.signer_role) as DocumentSigner['role'],
    status: String(row.status) as DocumentSigner['status'],
    required: row.required !== false,
    signatureName: row.signature_name ? String(row.signature_name) : null,
    signatureMethod: row.signature_method
      ? String(row.signature_method) as DocumentSigner['signatureMethod']
      : null,
    documentChecksum: row.document_checksum ? String(row.document_checksum) : null,
    signedAt: row.signed_at ? String(row.signed_at) : null,
  }
}

function mapEvent(row: Record<string, unknown>): DocumentEvent {
  return {
    id: Number(row.id),
    actorId: row.actor_id ? String(row.actor_id) : null,
    eventType: String(row.event_type) as DocumentEvent['eventType'],
    metadata: (row.metadata as Record<string, unknown> | null) || {},
    createdAt: String(row.created_at),
  }
}

function mapDocument(row: Record<string, unknown>): ViewingDocument {
  const signerRows = Array.isArray(row.document_signers) ? row.document_signers : []
  const eventRows = Array.isArray(row.document_events) ? row.document_events : []
  return {
    id: String(row.id),
    appointmentId: row.appointment_id ? String(row.appointment_id) : null,
    propertyId: row.property_id ? String(row.property_id) : null,
    templateId: row.template_id ? String(row.template_id) : null,
    userId: String(row.user_id),
    title: String(row.title),
    docType: String(row.type) as ViewingDocumentType,
    status: String(row.status) as ViewingDocument['status'],
    visibility: String(row.visibility || 'PRIVATE') as ViewingDocument['visibility'],
    storageBucket: String(row.storage_bucket || DOCUMENT_BUCKET),
    storagePath: row.storage_path ? String(row.storage_path) : null,
    fileName: String(row.file_name || row.title),
    fileType: String(row.mime_type || 'application/octet-stream'),
    byteSize: Number(row.byte_size || 0),
    checksum: row.checksum ? String(row.checksum) : null,
    version: Number(row.version || 1),
    uploadedAt: String(row.created_at),
    lockedAt: row.locked_at ? String(row.locked_at) : null,
    signedAt: row.signed_at ? String(row.signed_at) : null,
    signatureLevel: row.signature_level ? String(row.signature_level) : null,
    signatureRequirement: String(row.signature_requirement || 'SIMPLE') as ViewingDocument['signatureRequirement'],
    templateName: row.template_name ? String(row.template_name) : null,
    templateVersion: row.template_version == null ? null : Number(row.template_version),
    legalVersion: row.legal_version ? String(row.legal_version) : null,
    consumerContract: Boolean(row.consumer_contract),
    fiscalRegistrationDueAt: row.fiscal_registration_due_at ? String(row.fiscal_registration_due_at) : null,
    retentionUntil: row.retention_until ? String(row.retention_until) : null,
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    supersedesDocumentId: row.supersedes_document_id
      ? String(row.supersedes_document_id)
      : null,
    signers: signerRows.map((item) => mapSigner(item as Record<string, unknown>)),
    events: eventRows.map((item) => mapEvent(item as Record<string, unknown>)),
  }
}

const DOCUMENT_SELECT_LEGACY = `
  id, appointment_id, property_id, template_id, user_id, title, type, status,
  visibility, storage_bucket, storage_path, file_name, mime_type, byte_size,
  checksum, version, created_at, locked_at, signed_at, signature_level,
  signature_requirement, template_name, template_version, legal_version,
  consumer_contract, fiscal_registration_due_at, retention_until,
  document_signers(id, user_id, signer_role, status, required, signature_name,
    signature_method, document_checksum, signed_at),
  document_events(id, actor_id, event_type, metadata, created_at)
`
// Phase 55 vault columns (migration 20261230120000). Pre-migration the
// legacy select still lists every document; expiry then reads as
// unknown and no version chain is shown — both honest, nothing invented.
const DOCUMENT_SELECT = DOCUMENT_SELECT_LEGACY.replace(
  'consumer_contract, fiscal_registration_due_at, retention_until,',
  'consumer_contract, fiscal_registration_due_at, retention_until, expires_at, supersedes_document_id,',
)

export async function listViewingDocuments(appointmentId?: string): Promise<ViewingDocument[]> {
  const run = (select: string) => {
    let query = supabase
      .from('client_documents')
      .select(select)
      .order('created_at', { ascending: false })
    if (appointmentId) query = query.eq('appointment_id', appointmentId)
    return query
  }
  let result = await run(DOCUMENT_SELECT)
  if (result.error && isDocumentVaultMissingError(result.error)) {
    result = await run(DOCUMENT_SELECT_LEGACY)
  }
  if (result.error) throw new Error(result.error.message)
  return (result.data || []).map((row) => mapDocument(row as unknown as Record<string, unknown>))
}

function sanitizeFileName(value: string): string {
  const cleaned = value.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-')
  return cleaned.replace(/^[-.]+|[-.]+$/g, '').slice(0, 120) || 'document'
}

async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export interface UploadDocumentInput {
  user: User
  viewing: Vizionare
  docType: ViewingDocumentType
  file: File
  documentOwnerId?: string
  title?: string
  /** Phase 55 owner-declared validity end (ISO), or null/omitted = unknown. */
  expiresAt?: string | null
  /** Phase 55: document this upload replaces; version becomes old + 1. */
  supersedes?: { id: string; version: number }
  templateId?: string | null
  status?: ViewingDocument['status']
  legal?: {
    templateName: string
    templateVersion: number
    legalVersion: string
    templateSnapshot: Record<string, unknown>
    documentData: Record<string, string>
    legalBasis: unknown[]
    signatureRequirement: LegalSignatureRequirement
    consumerContract: boolean
    withdrawalNoticeVersion?: string | null
    fiscalRegistrationDueAt?: string | null
    retentionUntil?: string | null
  }
}

export async function uploadViewingDocument(input: UploadDocumentInput): Promise<ViewingDocument> {
  const documentId = crypto.randomUUID()
  const safeName = sanitizeFileName(input.file.name)
  const nextVersion = input.supersedes ? input.supersedes.version + 1 : 1
  const storagePath = `${input.user.id}/${input.viewing.id}/${documentId}/v${nextVersion}-${safeName}`
  const checksum = await sha256(input.file)
  const documentOwnerId = input.documentOwnerId
    || input.viewing.clientId
    || input.viewing.userId
    || input.user.id

  const { error: uploadError } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .upload(storagePath, input.file, {
      cacheControl: '3600',
      contentType: input.file.type || 'application/octet-stream',
      upsert: false,
    })

  if (uploadError) throw new Error(uploadError.message)

  const insertRow = (vault: boolean) => ({
      id: documentId,
      user_id: documentOwnerId,
      appointment_id: input.viewing.id,
      property_id: input.viewing.propertyUuid || null,
      template_id: input.templateId || null,
      title: input.title || input.file.name,
      type: input.docType,
      status: input.status || 'UPLOADED',
      visibility: input.legal ? 'PARTICIPANTS' : 'AGENT',
      storage_bucket: DOCUMENT_BUCKET,
      storage_path: storagePath,
      file_name: input.file.name,
      mime_type: input.file.type || 'application/octet-stream',
      byte_size: input.file.size,
      checksum,
      version: 1,
      uploaded_by: input.user.id,
      template_name: input.legal?.templateName || null,
      template_version: input.legal?.templateVersion || null,
      legal_version: input.legal?.legalVersion || null,
      template_snapshot: input.legal?.templateSnapshot || {},
      document_data: input.legal?.documentData || {},
      legal_basis_snapshot: input.legal?.legalBasis || [],
      signature_requirement: input.legal?.signatureRequirement || 'SIMPLE',
      consumer_contract: input.legal?.consumerContract || false,
      withdrawal_notice_version: input.legal?.withdrawalNoticeVersion || null,
      fiscal_registration_due_at: input.legal?.fiscalRegistrationDueAt || null,
      retention_until: input.legal?.retentionUntil || null,
      jurisdiction: 'RO',
      ...(vault
        ? {
            expires_at: input.expiresAt ?? null,
            supersedes_document_id: input.supersedes?.id ?? null,
          }
        : {}),
  })
  const version = nextVersion
  let result = await supabase
    .from('client_documents')
    .insert({ ...insertRow(true), version })
    .select(DOCUMENT_SELECT)
    .single()
  if (result.error && isDocumentVaultMissingError(result.error)) {
    // Pre-migration grace: the file still lands exactly as before
    // (version 1, no expiry/chain recorded). Callers that asked for
    // vault fields check `vaultFieldsPending` and tell the user.
    result = await supabase
      .from('client_documents')
      .insert(insertRow(false))
      .select(DOCUMENT_SELECT_LEGACY)
      .single()
    if (!result.error && (input.expiresAt || input.supersedes)) {
      return { ...mapDocument(result.data as unknown as Record<string, unknown>), vaultFieldsPending: true }
    }
  }
  const { data, error } = result
  if (error) {
    await supabase.storage.from(DOCUMENT_BUCKET).remove([storagePath])
    throw new Error(error.message)
  }

  return mapDocument(data as unknown as Record<string, unknown>)
}

export async function deleteViewingDocument(document: ViewingDocument): Promise<void> {
  if (document.lockedAt || document.status === 'SIGNED' || document.status === 'PARTIALLY_SIGNED') {
    throw new Error('Documentele semnate sau aflate in semnare nu pot fi sterse.')
  }

  if (document.storagePath) {
    const { error: storageError } = await supabase.storage
      .from(document.storageBucket)
      .remove([document.storagePath])
    if (storageError) throw new Error(storageError.message)
  }

  const { error } = await supabase.from('client_documents').delete().eq('id', document.id)
  if (error) throw new Error(error.message)
}

export async function createDocumentUrl(document: ViewingDocument, download = false): Promise<string> {
  if (!document.storagePath) throw new Error('Documentul nu are un fisier asociat.')
  const { data, error } = await supabase.storage
    .from(document.storageBucket)
    .createSignedUrl(document.storagePath, 120, download ? { download: document.fileName } : undefined)
  if (error || !data?.signedUrl) throw new Error(error?.message || 'Nu s-a putut deschide documentul.')
  return data.signedUrl
}

export async function signViewingDocument(
  signerId: string,
  userId: string,
  signatureName: string,
): Promise<void> {
  const consent = 'Confirm ca am citit documentul, ca datele sunt corecte si ca doresc sa il semnez electronic.'
  const { data, error } = await supabase
    .from('document_signers')
    .update({
      status: 'SIGNED',
      signature_name: signatureName.trim(),
      signature_method: 'TYPED',
      consent_text: consent,
      consent_version: 'RO-SIGN-1.0',
      signed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', signerId)
    .eq('user_id', userId)
    .eq('status', 'PENDING')
    .select('id')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Semnătura nu a fost înregistrată. Reîncarcă dosarul și verifică drepturile contului.')
}

export interface AgencyLegalProfile {
  id: string
  status: 'INCOMPLETE' | 'ACTIVE' | 'ARCHIVED'
  legalName: string
  tradeName: string
  legalForm: string
  cui: string
  tradeRegistryNumber: string
  registeredOffice: string
  correspondenceAddress: string
  email: string
  phone: string
  representativeName: string
  representativeCapacity: string
  iban: string
  bankName: string
  privacyNoticeUrl: string
  privacyNoticeVersion: string
  consumerNoticeVersion: string
}

export type AgencyLegalProfileInput = Omit<AgencyLegalProfile, 'id' | 'status'>

export interface LegalTemplateSummary {
  id: string
  name: string
  type: string
  version: number
  legalVersion: string
  legalBasis: unknown[]
  requiredFields: string[]
  signatureRequirement: LegalSignatureRequirement
  consumerWithdrawalRequired: boolean
  legalReviewStatus: 'REVIEW_REQUIRED' | 'APPROVED' | 'REJECTED'
  legalReviewerName: string | null
  legalReviewedAt: string | null
  body?: string
}

export interface LegalDocumentContext {
  template: LegalTemplateSummary
  values: Record<string, string>
  agencyProfile: AgencyLegalProfile | null
  agencyReady: boolean
}

function mapAgencyLegalProfile(row: Record<string, unknown>): AgencyLegalProfile {
  return {
    id: String(row.id),
    status: String(row.status) as AgencyLegalProfile['status'],
    legalName: String(row.legal_name || ''),
    tradeName: String(row.trade_name || ''),
    legalForm: String(row.legal_form || ''),
    cui: String(row.cui || ''),
    tradeRegistryNumber: String(row.trade_registry_number || ''),
    registeredOffice: String(row.registered_office || ''),
    correspondenceAddress: String(row.correspondence_address || ''),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    representativeName: String(row.representative_name || ''),
    representativeCapacity: String(row.representative_capacity || ''),
    iban: String(row.iban || ''),
    bankName: String(row.bank_name || ''),
    privacyNoticeUrl: String(row.privacy_notice_url || ''),
    privacyNoticeVersion: String(row.privacy_notice_version || '1.0'),
    consumerNoticeVersion: String(row.consumer_notice_version || '1.0'),
  }
}

function mapLegalTemplate(row: Record<string, unknown>, withBody = false): LegalTemplateSummary {
  return {
    id: String(row.id),
    name: String(row.name),
    type: String(row.type),
    version: Number(row.version || 1),
    legalVersion: String(row.legal_version || ''),
    legalBasis: Array.isArray(row.legal_basis) ? row.legal_basis : [],
    requiredFields: Array.isArray(row.required_fields) ? row.required_fields.map(String) : [],
    signatureRequirement: String(row.signature_requirement || 'SIMPLE') as LegalSignatureRequirement,
    consumerWithdrawalRequired: Boolean(row.consumer_withdrawal_required),
    legalReviewStatus: String(row.legal_review_status || 'REVIEW_REQUIRED') as LegalTemplateSummary['legalReviewStatus'],
    legalReviewerName: row.legal_reviewer_name ? String(row.legal_reviewer_name) : null,
    legalReviewedAt: row.legal_reviewed_at ? String(row.legal_reviewed_at) : null,
    body: withBody ? String(row.body || '') : undefined,
  }
}

const AGENCY_PROFILE_SELECT = `
  id, status, legal_name, trade_name, legal_form, cui, trade_registry_number,
  registered_office, correspondence_address, email, phone,
  representative_name, representative_capacity, iban, bank_name,
  privacy_notice_url, privacy_notice_version, consumer_notice_version
`

const LEGAL_TEMPLATE_SELECT = `
  id, name, type, body, version, legal_version, legal_basis, required_fields,
  signature_requirement, consumer_withdrawal_required, legal_review_status,
  legal_reviewer_name, legal_reviewed_at
`

export async function getAgencyLegalProfile(): Promise<AgencyLegalProfile | null> {
  const { data, error } = await supabase
    .from('agency_legal_profiles')
    .select(AGENCY_PROFILE_SELECT)
    .eq('is_current', true)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data ? mapAgencyLegalProfile(data as Record<string, unknown>) : null
}

export async function saveAgencyLegalProfile(
  userId: string,
  input: AgencyLegalProfileInput,
  existingId?: string,
): Promise<AgencyLegalProfile> {
  const payload = {
    is_current: true,
    status: 'ACTIVE',
    legal_name: input.legalName.trim(),
    trade_name: input.tradeName.trim(),
    legal_form: input.legalForm.trim(),
    cui: input.cui.trim(),
    trade_registry_number: input.tradeRegistryNumber.trim(),
    registered_office: input.registeredOffice.trim(),
    correspondence_address: input.correspondenceAddress.trim() || null,
    email: input.email.trim(),
    phone: input.phone.trim(),
    representative_name: input.representativeName.trim(),
    representative_capacity: input.representativeCapacity.trim(),
    iban: input.iban.trim() || null,
    bank_name: input.bankName.trim() || null,
    privacy_notice_url: input.privacyNoticeUrl.trim(),
    privacy_notice_version: input.privacyNoticeVersion.trim(),
    consumer_notice_version: input.consumerNoticeVersion.trim(),
    updated_by: userId,
    updated_at: new Date().toISOString(),
  }

  const query = existingId
    ? supabase.from('agency_legal_profiles').update(payload).eq('id', existingId)
    : supabase.from('agency_legal_profiles').insert(payload)
  const { data, error } = await query.select(AGENCY_PROFILE_SELECT).single()
  if (error) throw new Error(error.message)
  return mapAgencyLegalProfile(data as Record<string, unknown>)
}

export async function listLegalTemplates(): Promise<LegalTemplateSummary[]> {
  const { data, error } = await supabase
    .from('admin_document_templates')
    .select(LEGAL_TEMPLATE_SELECT)
    .eq('status', 'ACTIVE')
    .not('legal_version', 'is', null)
    .order('type')
  if (error) throw new Error(error.message)
  return (data || []).map((row) => mapLegalTemplate(row as Record<string, unknown>))
}

export async function approveLegalTemplate(
  templateId: string,
  userId: string,
  reviewerName: string,
): Promise<void> {
  if (reviewerName.trim().length < 3) throw new Error('Introdu numele complet al revizorului juridic.')
  const { data, error } = await supabase
    .from('admin_document_templates')
    .update({
      legal_review_status: 'APPROVED',
      legal_reviewed_by: userId,
      legal_reviewer_name: reviewerName.trim(),
      legal_reviewed_at: new Date().toISOString(),
    })
    .eq('id', templateId)
    .select('id')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Șablonul nu a fost aprobat. Reîncarcă pagina și verifică drepturile de administrator.')
}

function inputDate(value: Date): string {
  return value.toISOString().slice(0, 10)
}

function inputDateTime(value: Date): string {
  const offset = value.getTimezoneOffset() * 60_000
  return new Date(value.getTime() - offset).toISOString().slice(0, 16)
}

function plusDays(value: Date, days: number): Date {
  const next = new Date(value)
  next.setDate(next.getDate() + days)
  return next
}

function plusYears(value: Date, years: number): Date {
  const next = new Date(value)
  next.setFullYear(next.getFullYear() + years)
  return next
}

export async function loadLegalDocumentContext(
  kind: LegalDocumentKind,
  _user: User,
  viewing: Vizionare,
): Promise<LegalDocumentContext> {
  const definition = getLegalDocumentDefinition(kind)
  const [templateResult, agencyResult, appointmentResult] = await Promise.all([
    supabase
      .from('admin_document_templates')
      .select(LEGAL_TEMPLATE_SELECT)
      .eq('type', definition.templateType)
      .eq('status', 'ACTIVE')
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('agency_legal_profiles')
      .select(AGENCY_PROFILE_SELECT)
      .eq('is_current', true)
      .maybeSingle(),
    supabase
      .from('appointments')
      .select(`
        id, client_id, client_name, client_email, client_phone, agent_id,
        property_reference, property_title, status, checked_in_at, completed_at,
        properties(id, title, address, price, currency, transaction_type, owner_id,
          profiles!properties_owner_id_fkey(full_name, name, email, phone))
      `)
      .eq('id', viewing.id)
      .maybeSingle(),
  ])

  if (templateResult.error) throw new Error(templateResult.error.message)
  if (!templateResult.data) throw new Error('Șablonul juridic activ nu este disponibil.')
  if (agencyResult.error) throw new Error(agencyResult.error.message)
  if (appointmentResult.error) throw new Error(appointmentResult.error.message)

  const template = mapLegalTemplate(templateResult.data as Record<string, unknown>, true)
  if (!template.body || template.body.trim().length < 200) {
    throw new Error('Șablonul juridic este incomplet și nu poate fi folosit.')
  }

  const agency = agencyResult.data
    ? mapAgencyLegalProfile(agencyResult.data as Record<string, unknown>)
    : null
  if (!appointmentResult.data) throw new Error('Dosarul nu mai este disponibil. Reîncarcă lista dosarelor.')
  const appointment = appointmentResult.data as Record<string, unknown>
  if (kind === 'viewing_report' && (
    !['COMPLETED', 'DONE'].includes(String(appointment.status || '').toUpperCase())
    || !appointment.checked_in_at
    || !appointment.completed_at
  )) {
    throw new Error('Fișa se generează numai după ce agentul confirmă prezența și finalizează vizionarea.')
  }
  const property = relationRow(appointment.properties)
  const owner = relationRow(property?.profiles)
  let clientProfile: Record<string, unknown> | null = null
  if (appointment.client_id) {
    const { data } = await supabase
      .from('profiles')
      .select('full_name, name, email, phone')
      .eq('id', String(appointment.client_id))
      .maybeSingle()
    clientProfile = data as Record<string, unknown> | null
  }

  const now = new Date()
  const leaseStart = inputDate(now)
  const leaseEnd = inputDate(plusYears(now, 1))
  const clientName = String(
    clientProfile?.full_name
      || clientProfile?.name
      || appointment.client_name
      || '',
  )
  const propertyAddress = String(property?.address || '')
  const propertyTitle = String(appointment.property_title || property?.title || viewing.propertyTitle)
  const privacyUrl = agency?.privacyNoticeUrl || ''
  const transactionType = String(property?.transaction_type || '').toUpperCase()
  const isRental = ['RENT', 'ÎNCHIRIERE'].includes(transactionType)
  const isSale = ['SALE', 'VÂNZARE', 'CUMPĂRARE'].includes(transactionType)

  const values: Record<string, string> = {
    legal_version: template.legalVersion,
    document_reference: `HQS-${inputDate(now).replaceAll('-', '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    agency_legal_name: agency?.legalName || '',
    agency_cui: agency?.cui || '',
    agency_trade_registry: agency?.tradeRegistryNumber || '',
    agency_registered_office: agency?.registeredOffice || '',
    agency_email: agency?.email || '',
    agency_phone: agency?.phone || '',
    agency_representative: agency
      ? `${agency.representativeName}, ${agency.representativeCapacity}`
      : '',
    agent_name: viewing.staffName || '',
    client_name: clientName,
    client_email: String(clientProfile?.email || appointment.client_email || ''),
    client_phone: String(clientProfile?.phone || appointment.client_phone || ''),
    client_id_document: '',
    client_address: '',
    owner_name: String(owner?.full_name || owner?.name || ''),
    owner_email: String(owner?.email || ''),
    owner_phone: String(owner?.phone || ''),
    owner_id_document: '',
    owner_address: '',
    owner_payment_account: '',
    property_title: propertyTitle,
    property_reference: String(appointment.property_reference || viewing.propertyId || ''),
    property_address: propertyAddress,
    property_cadastral: '',
    property_description: propertyTitle,
    property_encumbrances: '',
    ownership_title: '',
    transaction_type: isRental ? 'închiriere' : isSale ? (kind === 'brokerage_agreement' ? 'cumpărare' : 'vânzare') : '',
    asking_price: property?.price == null ? '' : String(property.price),
    offered_price: property?.price == null ? '' : String(property.price),
    currency: String(property?.currency || 'EUR'),
    viewing_date: viewing.date,
    viewing_time: `${viewing.startTime} - ${viewing.endTime}`,
    actual_check_in_at: appointment.checked_in_at
      ? new Date(String(appointment.checked_in_at)).toLocaleString('ro-RO')
      : '',
    actual_completed_at: appointment.completed_at
      ? new Date(String(appointment.completed_at)).toLocaleString('ro-RO')
      : '',
    notes: cleanViewingNotesForDocument(viewing.notes),
    contract_start_date: inputDate(now),
    contract_end_date: inputDate(plusYears(now, 1)),
    exclusivity_type: 'neexclusiv',
    commission_value: '',
    commission_unit: '% din prețul tranzacției',
    vat_treatment: 'se adaugă TVA conform cotei legale aplicabile',
    commission_example: '',
    commission_due_event: '',
    commission_payment_term: '',
    protection_period: '',
    termination_notice: '30 de zile calendaristice',
    marketing_channels: 'site-ul agenției și portalurile imobiliare aprobate de Proprietar',
    privacy_notice_url: privacyUrl,
    privacy_notice_version: agency?.privacyNoticeVersion || '',
    offer_conditions: '',
    offer_valid_until: inputDateTime(plusDays(now, 3)),
    reservation_amount: '',
    reservation_payment_method: 'transfer bancar',
    reservation_holder: '',
    reservation_legal_nature: '',
    refund_conditions: '',
    retention_conditions: '',
    due_diligence_deadline: inputDate(plusDays(now, 10)),
    notary_or_lawyer: '',
    reservation_end_event: '',
    rental_purpose: 'locuință',
    occupants: clientName,
    pets_policy: 'numai cu acordul prealabil scris al Locatorului',
    lease_start_date: leaseStart,
    lease_end_date: leaseEnd,
    handover_date: leaseStart,
    rent_amount: !isRental || property?.price == null ? '' : String(property.price),
    rent_due_day: '5',
    rent_payment_method: 'transfer bancar',
    exchange_rate_rule: 'cursul BNR din ziua plății',
    rent_adjustment_rule: 'numai prin act adițional acceptat de ambele părți',
    deposit_amount: '',
    deposit_return_term: '15 zile calendaristice',
    tenant_costs: 'utilitățile și cheltuielile de consum individual aferente perioadei de folosință',
    landlord_costs: 'impozitele proprietății și reparațiile care revin locatorului potrivit legii',
    inspection_notice: '48 de ore',
    fiscal_registration_due_date: inputDate(plusDays(now, 30)),
    rental_contract_date: inputDate(now),
    handover_date_time: inputDateTime(now),
    property_condition: '',
    existing_defects: '',
    photo_evidence_reference: '',
    electricity_meter: '',
    gas_meter: '',
    cold_water_meter: '',
    hot_water_meter: '',
    other_meters: 'Nu se aplică',
    keys_and_access_devices: '',
    remaining_key_holders: '',
    inventory: '',
    delivered_documents: '',
    handover_payments: '',
  }

  return {
    template,
    values,
    agencyProfile: agency,
    agencyReady: !definition.requiresAgencyProfile || agency?.status === 'ACTIVE',
  }
}

function slugPart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
}

export async function generateLegalDocument(input: {
  kind: LegalDocumentKind
  user: User
  viewing: Vizionare
  values: Record<string, string>
  consumerContract?: boolean
  expectedContext?: LegalDocumentContext
}): Promise<ViewingDocument> {
  const definition = getLegalDocumentDefinition(input.kind)
  const context = await loadLegalDocumentContext(input.kind, input.user, input.viewing)
  if (!context.agencyReady) {
    throw new Error('Profilul juridic al agenției trebuie completat și activat de administrator.')
  }

  if (input.expectedContext) assertDraftContextCurrent(definition, input.expectedContext, context)
  const values = prepareDraftValues(definition, context.values, input.values)
  // Keep the reference shown during review; all other system values come from the fresh context.
  const expectedReference = input.expectedContext?.values.document_reference
  if (expectedReference !== undefined) values.document_reference = expectedReference
  const issues = getDraftIssues(definition, context.template, values)
  if (issues.length) throw new Error(issues.map(issue => `${issue.label}: ${issue.message}`).join(' '))
  const body = renderDraftText(context.template.body || '', values)
  if (/{{[^{}]*}}/.test(body)) throw new Error('Șablonul conține câmpuri care nu au fost rezolvate.')

  const reviewed = context.template.legalReviewStatus === 'APPROVED'
  const status: ViewingDocument['status'] = reviewed
    && context.template.signatureRequirement === 'SIMPLE'
    ? 'READY_TO_SIGN'
    : 'DRAFT'
  const title = `${definition.title} - ${input.viewing.propertyTitle}`
  const fileName = `${slugPart(definition.shortTitle)}-${input.viewing.date}-${context.template.legalVersion}.pdf`
  // pdf-lib (~425 KB chunk) loads only when a document is actually
  // generated, not with every route importing viewing-documents (Phase 19).
  const { createDocumentPdf } = await import('@/lib/documents/pdf')
  const file = await createDocumentPdf(title, body, fileName)

  return uploadViewingDocument({
    user: input.user,
    viewing: input.viewing,
    docType: definition.documentType,
    file,
    title,
    templateId: context.template.id,
    status,
    legal: {
      templateName: context.template.name,
      templateVersion: context.template.version,
      legalVersion: context.template.legalVersion,
      templateSnapshot: {
        id: context.template.id,
        name: context.template.name,
        type: context.template.type,
        body: context.template.body,
        version: context.template.version,
        legal_version: context.template.legalVersion,
        legal_review_status: context.template.legalReviewStatus,
        legal_reviewer_name: context.template.legalReviewerName,
        legal_reviewed_at: context.template.legalReviewedAt,
      },
      documentData: values,
      legalBasis: context.template.legalBasis,
      signatureRequirement: context.template.signatureRequirement,
      consumerContract: Boolean(input.consumerContract),
      withdrawalNoticeVersion: input.consumerContract
        ? context.agencyProfile?.consumerNoticeVersion || null
        : null,
      fiscalRegistrationDueAt: input.kind === 'rental_contract'
        ? values.fiscal_registration_due_date
        : null,
    },
  })
}
