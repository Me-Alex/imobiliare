/**
 * Transaction workspace types and pure journey/offer logic, split from
 * `transaction-workspace.ts` (which re-exports this module and the data
 * layer, so existing importers are unchanged).
 */
import type { AccountRole } from '@/lib/account-roles'
import { getPublishedPropertyQuality } from '@/lib/property-publication-readiness'
import { isOfferExpiredByClock } from '@/lib/offer-workflow'

export const DEAL_STAGES = ['NEW', 'QUALIFIED', 'VIEWING', 'OFFER', 'CONTRACT', 'CLOSED_WON', 'CLOSED_LOST'] as const
export const CRM_STAGES = ['NEW', 'QUALIFIED', 'VIEWING', 'OFFER', 'CONTRACT'] as const

export type DealStage = (typeof DEAL_STAGES)[number]
export type CrmStage = (typeof CRM_STAGES)[number]

export interface WorkspaceProfile {
  id?: string
  full_name?: string | null
  name?: string | null
  email?: string | null
  avatar_url?: string | null
}

export interface WorkspaceProperty {
  id: string
  title: string
  slug?: string | null
  address?: string | null
  city?: string | null
  zone?: string | null
  sector?: string | null
  type?: string | null
  transaction_type?: string | null
  status?: string | null
  price?: number | string | null
  currency?: string | null
  area_sqm?: number | string | null
  cover_image_url?: string | null
  description?: string | null
  rooms?: number | null
  bathrooms?: number | null
  year_built?: number | string | null
  lat?: number | string | null
  lng?: number | string | null
  gallery_urls?: string[] | null
  amenities?: string[] | null
  agent_id?: string | null
  owner_id?: string | null
  // Declared trust fields (Phase 5); absent pre-migration.
  responsible_name?: string | null
  responsible_role?: string | null
  commission_type?: string | null
  commission_percent?: number | string | null
  commission_amount?: number | string | null
  commission_currency?: string | null
  commission_payer?: string | null
  commission_note?: string | null
  monthly_costs?: number | string | null
  monthly_costs_currency?: string | null
  energy_class?: string | null
  energy_certificate_number?: string | null
  energy_certificate_expires_at?: string | null
  cadastre_status?: string | null
  cadastral_number?: string | null
  documents_status?: string | null
  trust_verification_status?: string | null
  trust_verified_at?: string | null
  trust_reviewed_at?: string | null
  // Last recorded price change (Phase 5 slice 2), attached by the owner
  // snapshot from property_price_history; absent pre-migration.
  price_last_change_at?: string | null
  previous_price?: number | null
  previous_currency?: string | null
  price_change_percent?: number | null
  created_at?: string | null
  updated_at?: string | null
  virtual_tours?: Array<{
    id?: string | null
    status?: string | null
    provider?: string | null
    external_url?: string | null
    entry_scene_id?: string | null
    title?: string | null
  }> | {
    id?: string | null
    status?: string | null
    provider?: string | null
    external_url?: string | null
    entry_scene_id?: string | null
    title?: string | null
  } | null
}

export interface DealParticipant {
  profile_id: string
  participant_role: string
  attendance_status: string
  confirmed_at?: string | null
  profiles?: WorkspaceProfile | WorkspaceProfile[] | null
}

export interface DealAppointment {
  appointment_id: string
  appointments?: {
    id: string
    requested_at: string
    start_at?: string | null
    end_at?: string | null
    status: string
    checked_in_at?: string | null
    completed_at?: string | null
    rating?: number | null
    feedback?: string | null
    would_proceed?: boolean | null
    client_name?: string | null
    staff_name?: string | null
  } | Array<{
    id: string
    requested_at: string
    start_at?: string | null
    end_at?: string | null
    status: string
    checked_in_at?: string | null
    completed_at?: string | null
    rating?: number | null
    feedback?: string | null
    would_proceed?: boolean | null
    client_name?: string | null
    staff_name?: string | null
  }> | null
}

export interface DealRequirement {
  id: string
  document_id?: string | null
  document_type: string
  label: string
  responsible_role: string
  assigned_to?: string | null
  status: string
  due_at?: string | null
  notes?: string | null
  /** Phase 108 response/review; absent pre-migration. */
  response_note?: string | null
  responded_at?: string | null
  responded_by?: string | null
  review_note?: string | null
  reviewed_at?: string | null
  reviewed_by?: string | null
  client_documents?: {
    id: string
    title: string
    type: string
    status: string
    version: number
    signed_at?: string | null
    signature_requirement?: string | null
    document_signers?: Array<{
      id: string
      user_id: string
      signer_role: string
      status: string
      signed_at?: string | null
    }> | null
  } | Array<{
    id: string
    title: string
    type: string
    status: string
    version: number
    signed_at?: string | null
    signature_requirement?: string | null
    document_signers?: Array<{
      id: string
      user_id: string
      signer_role: string
      status: string
      signed_at?: string | null
    }> | null
  }> | null
}

export interface DealEvent {
  id: number
  actor_id?: string | null
  event_type: string
  summary: string
  metadata?: Record<string, unknown>
  created_at: string
}

export interface DealOffer {
  id: string
  user_id?: string | null
  parent_offer_id?: string | null
  created_by?: string | null
  offer_kind: 'OFFER' | 'COUNTER_OFFER'
  offer_price: number | string
  list_price: number | string
  currency: string
  status: string
  notes?: string | null
  submitted_at?: string | null
  expires_at?: string | null
  /** Phase 25 structured terms; absent pre-migration / when unspecified. */
  deposit_amount?: number | string | null
  financing_type?: string | null
  closing_target_date?: string | null
  conditions?: string | null
  created_at: string
  updated_at?: string | null
}

export interface DealRoom {
  id: string
  property_id: string
  primary_client_id?: string | null
  owner_id?: string | null
  agent_id?: string | null
  lead_id?: string | null
  title: string
  stage: DealStage
  status: string
  next_step?: string | null
  next_step_owner_id?: string | null
  next_step_due_at?: string | null
  /** Phase 107 conversion snapshot; absent pre-migration. */
  accepted_offer_id?: string | null
  agreed_price?: number | string | null
  agreed_currency?: string | null
  agreed_deposit_amount?: number | string | null
  agreed_financing_type?: string | null
  agreed_closing_target_date?: string | null
  agreed_conditions?: string | null
  agreement_recorded_at?: string | null
  created_at: string
  updated_at: string
  properties?: WorkspaceProperty | WorkspaceProperty[] | null
  deal_participants?: DealParticipant[] | null
  deal_appointments?: DealAppointment[] | null
  deal_document_requirements?: DealRequirement[] | null
  deal_events?: DealEvent[] | null
  property_offers?: DealOffer[] | null
}

export interface CrmLead {
  id: string
  name: string
  email?: string | null
  phone?: string | null
  status: string
  source?: string | null
  score: number
  property_id?: string | null
  agent_id?: string | null
  zone_interest?: string | null
  budget_min?: number | string | null
  budget_max?: number | string | null
  first_response_at?: string | null
  last_contact_at?: string | null
  next_follow_up_at?: string | null
  response_due_at?: string | null
  created_at: string
  updated_at?: string | null
  properties?: WorkspaceProperty | WorkspaceProperty[] | null
}

export interface CrmFollowUp {
  id: string
  lead_id: string
  assigned_to: string
  task_type: string
  title: string
  notes?: string | null
  due_at: string
  status: string
  outcome?: string | null
  completed_at?: string | null
}

export interface PropertyMetric {
  property_id: string
  metric_date: string
  views: number
  favorites: number
  inquiries: number
  viewings: number
}

export function relationOne<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

export const TERMINAL_OFFER_STATUSES = ['ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'] as const
export type DealOfferAction = 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'COUNTERED' | 'EXPIRED'

const COMPLETE_REQUIREMENT_STATUSES = new Set(['APPROVED', 'WAIVED'])
const RECEIVED_REQUIREMENT_STATUSES = new Set(['UPLOADED', 'UNDER_REVIEW', 'APPROVED', 'WAIVED'])
const COMPLETE_DOCUMENT_STATUSES = new Set(['SIGNED', 'APPROVED'])
const BLOCKED_DOCUMENT_STATUSES = new Set(['REJECTED', 'DECLINED', 'EXPIRED'])

export type DealRequirementBucket = 'missing' | 'received' | 'signing' | 'complete' | 'blocked'

export interface DealRequirementState {
  bucket: DealRequirementBucket
  displayStatus: string
  helper: string
  isReceived: boolean
  isComplete: boolean
  needsSignature: boolean
}

export function getDealRequirementState(requirement: DealRequirement): DealRequirementState {
  const document = relationOne(requirement.client_documents)
  const signers = document?.document_signers || []
  const requiredSigners = signers.filter((signer) => signer.status !== 'DECLINED')
  const signedCount = signers.filter((signer) => signer.status === 'SIGNED').length
  const needsSignature = signers.some((signer) => signer.status === 'PENDING')

  if (requirement.status === 'DECLINED') {
    return {
      bucket: 'blocked',
      displayStatus: 'DECLINED',
      helper: 'Persoana solicitată a răspuns că nu poate furniza documentul. Agentul decide următorul pas.',
      isReceived: false,
      isComplete: false,
      needsSignature: false,
    }
  }

  if (requirement.status === 'NEEDS_INFO') {
    return {
      bucket: 'missing',
      displayStatus: 'NEEDS_INFO',
      helper: 'Agenția a cerut completări. Responsabilul trebuie să răspundă sau să reîncarce documentul.',
      isReceived: false,
      isComplete: false,
      needsSignature: false,
    }
  }

  if (requirement.status === 'REJECTED' || (document && BLOCKED_DOCUMENT_STATUSES.has(document.status))) {
    return {
      bucket: 'blocked',
      displayStatus: 'REJECTED',
      helper: 'Documentul trebuie corectat sau reincarcat.',
      isReceived: false,
      isComplete: false,
      needsSignature: false,
    }
  }

  if (COMPLETE_REQUIREMENT_STATUSES.has(requirement.status) || (document && COMPLETE_DOCUMENT_STATUSES.has(document.status))) {
    return {
      bucket: 'complete',
      displayStatus: requirement.status === 'WAIVED' ? 'WAIVED' : document?.status || requirement.status,
      helper: requiredSigners.length > 0
        ? `Semnaturi complete: ${signedCount}/${requiredSigners.length}.`
        : 'Document verificat in dosar.',
      isReceived: true,
      isComplete: true,
      needsSignature: false,
    }
  }

  if (needsSignature && document) {
    return {
      bucket: 'signing',
      displayStatus: document.status,
      helper: `Asteapta semnaturi: ${signedCount}/${requiredSigners.length || signers.length}.`,
      isReceived: true,
      isComplete: false,
      needsSignature: true,
    }
  }

  if (document || RECEIVED_REQUIREMENT_STATUSES.has(requirement.status)) {
    return {
      bucket: 'received',
      displayStatus: document?.status || requirement.status,
      helper: document
        ? 'Document primit. Agentul il verifica si il asociaza cu pasul potrivit.'
        : 'Document primit, dar legatura cu fisierul nu este vizibila in acest cont.',
      isReceived: true,
      isComplete: false,
      needsSignature: false,
    }
  }

  return {
    bucket: 'missing',
    displayStatus: requirement.status || 'REQUIRED',
    helper: 'Document lipsa. Responsabilul trebuie sa il incarce sau sa ceara generarea lui.',
    isReceived: false,
    isComplete: false,
    needsSignature: false,
  }
}

export function summarizeDealRequirements(requirements: readonly DealRequirement[]) {
  const states = requirements.map((requirement) => getDealRequirementState(requirement))
  return {
    states,
    total: requirements.length,
    received: states.filter((state) => state.isReceived).length,
    complete: states.filter((state) => state.isComplete).length,
    missing: states.filter((state) => state.bucket === 'missing').length,
    blocked: states.filter((state) => state.bucket === 'blocked').length,
    signatures: states.filter((state) => state.needsSignature).length,
    receivedProgress: requirements.length ? Math.round(states.filter((state) => state.isReceived).length / requirements.length * 100) : 0,
    completeProgress: requirements.length ? Math.round(states.filter((state) => state.isComplete).length / requirements.length * 100) : 0,
  }
}

export interface DealStageGate {
  ok: boolean
  reason?: string
}

export type DealRoomActionState = 'current' | 'waiting' | 'blocked' | 'complete'

export interface DealRoomActionSummary {
  title: string
  description: string
  state: DealRoomActionState
  priority: 'normal' | 'high'
  page: 'deal-room' | 'documente'
  requirementId?: string
  offerId?: string
}

export function getDealStageGate(
  stage: DealStage,
  offers: readonly DealOffer[],
  requirements: readonly DealRequirement[],
): DealStageGate {
  const hasAcceptedOffer = offers.some((offer) => offer.status === 'ACCEPTED')
  const documentSummary = summarizeDealRequirements(requirements)

  if ((stage === 'CONTRACT' || stage === 'CLOSED_WON') && !hasAcceptedOffer) {
    return { ok: false, reason: 'Accepta o oferta inainte sa muti tranzactia in Contract.' }
  }

  if (stage === 'CONTRACT' && documentSummary.blocked > 0) {
    return { ok: false, reason: 'Corecteaza documentele respinse inainte de etapa Contract.' }
  }

  if (stage === 'CLOSED_WON') {
    if (documentSummary.total === 0) {
      return { ok: false, reason: 'Creeaza checklistul de documente inainte de finalizarea tranzactiei.' }
    }
    if (documentSummary.blocked > 0) {
      return { ok: false, reason: 'Există documente respinse sau expirate în dosarul de tranzacție.' }
    }
    if (documentSummary.signatures > 0) {
      return { ok: false, reason: 'Exista semnaturi obligatorii in asteptare.' }
    }
    if (documentSummary.complete < documentSummary.total) {
      return { ok: false, reason: 'Finalizeaza toate documentele obligatorii inainte de inchidere.' }
    }
  }

  return { ok: true }
}

function hasPendingSignatureForUser(requirement: DealRequirement, userId: string) {
  const document = relationOne(requirement.client_documents)
  return Boolean(document?.document_signers?.some((signer) =>
    signer.user_id === userId
    && signer.status === 'PENDING',
  ))
}

function isRequirementOwnedByRole(requirement: DealRequirement, role: AccountRole, userId: string) {
  return requirement.assigned_to ? requirement.assigned_to === userId : String(requirement.responsible_role || '').toUpperCase() === role
}

function isStaffRole(role: AccountRole) {
  return role === 'AGENT' || role === 'ADMIN'
}

export function isDealRequirementActionableFor(
  requirement: DealRequirement,
  role: AccountRole,
  userId: string,
) {
  const state = getDealRequirementState(requirement)
  if (state.isComplete) return false
  if (isStaffRole(role)) return true
  return hasPendingSignatureForUser(requirement, userId) || (['missing', 'blocked'].includes(state.bucket) && isRequirementOwnedByRole(requirement, role, userId))
}

export function countDealRoomDocumentActions(input: {
  role: AccountRole
  userId: string
  rooms: readonly DealRoom[]
}) {
  return input.rooms.reduce((total, room) => total + (room.deal_document_requirements || [])
    .filter((requirement) => isDealRequirementActionableFor(requirement, input.role, input.userId))
    .length, 0)
}

export function getDealRoomActionSummary(input: {
  room: DealRoom
  role: AccountRole
  userId: string
}): DealRoomActionSummary {
  if (input.room.stage === 'CLOSED_WON' || input.room.stage === 'CLOSED_LOST' || ['CLOSED_WON', 'CLOSED_LOST', 'CANCELLED', 'CLOSED'].includes(input.room.status)) {
    return {
      title: 'Tranzactie inchisa',
      description: 'Nu mai exista actiuni curente. Documentele si jurnalul raman disponibile pentru consultare.',
      state: 'complete',
      priority: 'normal',
      page: 'deal-room',
    }
  }

  const requirements = input.room.deal_document_requirements || []
  const offers = input.room.property_offers || []
  const activeOffer = getActiveDealOffer(offers)
  const allowedOfferActions = getAllowedDealOfferActions(activeOffer, input.role, input.userId, input.room)
  const canSendOffer = canSubmitDealOffer(getDealActor(input.room, input.role, input.userId, activeOffer?.user_id), activeOffer)
  const documentSummary = summarizeDealRequirements(requirements)
  const stageGate = getDealStageGate(input.room.stage, offers, requirements)

  const pendingSignatureRequirement = requirements.find((requirement) =>
    hasPendingSignatureForUser(requirement, input.userId),
  )
  if (pendingSignatureRequirement) {
    return {
      title: `Semneaza: ${pendingSignatureRequirement.label}`,
      description: 'Ai o semnatura obligatorie in asteptare. Verifica versiunea exacta si semneaza din dosarul digital.',
      state: 'current',
      priority: 'high',
      page: 'documente',
      requirementId: pendingSignatureRequirement.id,
    }
  }

  const ownRequirement = requirements.find((requirement) =>
    isRequirementOwnedByRole(requirement, input.role, input.userId)
    && ['missing', 'blocked'].includes(getDealRequirementState(requirement).bucket),
  )
  if (ownRequirement && !isStaffRole(input.role)) {
    const state = getDealRequirementState(ownRequirement)
    return {
      title: `${state.bucket === 'blocked' ? 'Corecteaza' : 'Rezolva'}: ${ownRequirement.label}`,
      description: state.helper,
      state: state.bucket === 'blocked' ? 'blocked' : 'current',
      priority: 'high',
      page: 'documente',
      requirementId: ownRequirement.id,
    }
  }

  if (isStaffRole(input.role) && documentSummary.blocked > 0) {
    return {
      title: `${documentSummary.blocked} document ${documentSummary.blocked === 1 ? 'blocat' : 'blocate'}`,
      description: 'Exista documente respinse, expirate sau care trebuie reincarcate inainte de contract.',
      state: 'blocked',
      priority: 'high',
      page: 'documente',
    }
  }

  if (allowedOfferActions.length > 0 && activeOffer) {
    const expiredOnly = allowedOfferActions.every(action => action === 'EXPIRED')
    return {
      title: expiredOnly ? 'Oferta a expirat' : activeOffer.offer_kind === 'COUNTER_OFFER' ? 'Raspunde la contraoferta' : 'Raspunde la oferta',
      description: expiredOnly
        ? 'Termenul de valabilitate a trecut, deci oferta nu mai poate fi acceptată. Marcheaz-o expirată în dosar sau pornește o ofertă nouă.'
        : `Negocierea activa este la ${formatDealAmount(activeOffer.offer_price, activeOffer.currency)}. Accepta, respinge sau pregateste o contraoferta.`,
      state: 'current',
      priority: 'high',
      page: 'deal-room',
      offerId: activeOffer.id,
    }
  }

  if (canSendOffer) {
    return {
      title: input.role === 'CLIENT' ? 'Trimite oferta' : 'Trimite contraoferta',
      description: input.role === 'CLIENT'
        ? 'Dacă proprietatea este potrivită, poți porni negocierea direct din dosarul de tranzacție.'
        : 'Poti raspunde clientului cu o valoare revizuita si nota pentru jurnalul negocierii.',
      state: 'current',
      priority: 'normal',
      page: 'deal-room',
      offerId: activeOffer?.id,
    }
  }

  if (isStaffRole(input.role) && !stageGate.ok) {
    return {
      title: 'Tranzactia are un blocaj de etapa',
      description: stageGate.reason || 'Verifica oferta acceptata, documentele si semnaturile inainte de avansarea etapei.',
      state: 'blocked',
      priority: 'high',
      page: stageGate.reason?.toLowerCase().includes('document') ? 'documente' : 'deal-room',
    }
  }

  const staffRequirement = isStaffRole(input.role)
    ? requirements.find((requirement) => !getDealRequirementState(requirement).isComplete)
    : null
  if (staffRequirement) {
    const state = getDealRequirementState(staffRequirement)
    return {
      title: `Verifica documentul: ${staffRequirement.label}`,
      description: state.helper,
      state: state.needsSignature ? 'waiting' : 'current',
      priority: 'normal',
      page: 'documente',
      requirementId: staffRequirement.id,
    }
  }

  if (input.room.next_step) {
    return {
      title: input.room.next_step,
      description: input.room.next_step_due_at
        ? `Termenul este setat pentru ${new Date(input.room.next_step_due_at).toLocaleDateString('ro-RO')}.`
        : 'Următorul pas este stabilit în dosarul de tranzacție.',
      state: 'current',
      priority: 'normal',
      page: 'deal-room',
    }
  }


  return {
    title: 'Asteapta actiunea urmatoare',
    description: 'Nu exista o actiune directa pentru rolul tau in acest moment; urmareste jurnalul si responsabilul curent.',
    state: 'waiting',
    priority: 'normal',
    page: 'deal-room',
  }
}

function formatDealAmount(value: number | string, currency = 'EUR') {
  return new Intl.NumberFormat('ro-RO', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(Number(value))
}

export function isTerminalDealOffer(offer: DealOffer): boolean {
  return (TERMINAL_OFFER_STATUSES as readonly string[]).includes(offer.status)
}

export function getActiveDealOffer(offers: readonly DealOffer[]): DealOffer | null {
  return [...offers]
    .sort((a, b) => +new Date(b.submitted_at || b.created_at) - +new Date(a.submitted_at || a.created_at))
    .find((offer) => !isTerminalDealOffer(offer)) || null
}

/** Match transition_deal_offer's actor precedence within this specific room. */
export function getDealActor(room: DealRoom, accountRole: string, userId: string, offerClientId?: string | null): string {
  if (accountRole.toUpperCase() === 'ADMIN') return 'ADMIN'
  if (room.agent_id === userId) return 'AGENT'
  if (room.owner_id === userId) return 'OWNER'
  if (room.primary_client_id === userId || offerClientId === userId) return 'CLIENT'
  return room.deal_participants?.find(participant => participant.profile_id === userId)?.participant_role?.toUpperCase() || 'PARTICIPANT'
}

export function getAllowedDealOfferActions(
  offer: DealOffer | null,
  role?: string | null,
  userId?: string | null,
  room?: DealRoom | null,
): DealOfferAction[] {
  if (!offer || !role || !userId || isTerminalDealOffer(offer)) return []
  const normalizedRole = room ? getDealActor(room, role, userId, offer.user_id) : role.toUpperCase()
  // Phase 25: once expires_at passes, the offer can no longer be
  // accepted/rejected/countered/withdrawn — any participant side may
  // only record the expiry (the RPC enforces the same rule).
  if (isOfferExpiredByClock(offer)) {
    return ['CLIENT', 'OWNER', 'AGENT', 'ADMIN'].includes(normalizedRole) ? ['EXPIRED'] : []
  }
  const isClient = normalizedRole === 'CLIENT'
  const isStaffSide = ['OWNER', 'AGENT', 'ADMIN'].includes(normalizedRole)

  if (offer.offer_kind === 'OFFER' && ['SUBMITTED', 'COUNTERED'].includes(offer.status) && isClient
    && (offer.created_by === userId || offer.user_id === userId || room?.primary_client_id === userId)) return ['WITHDRAWN']
  if (offer.status !== 'SUBMITTED') return []

  if (offer.offer_kind === 'OFFER') {
    if (isStaffSide) return ['ACCEPTED', 'REJECTED', 'COUNTERED']
  }

  if (offer.offer_kind === 'COUNTER_OFFER') {
    if (isClient) return ['ACCEPTED', 'REJECTED', 'COUNTERED']
    if (normalizedRole === 'AGENT' || normalizedRole === 'ADMIN') return ['ACCEPTED', 'REJECTED', 'COUNTERED']
  }

  return []
}

export function canSubmitDealOffer(
  role?: string | null,
  activeOffer?: DealOffer | null,
): boolean {
  const normalizedRole = String(role || '').toUpperCase()
  // An expired offer no longer blocks a fresh client offer, and the
  // owner side cannot counter an offer that is already out of time.
  if (activeOffer && isOfferExpiredByClock(activeOffer)) return normalizedRole === 'CLIENT'
  if (!activeOffer) return normalizedRole === 'CLIENT'
  if (activeOffer.status !== 'SUBMITTED') return normalizedRole === 'CLIENT'
  if (activeOffer.offer_kind === 'OFFER') return ['OWNER', 'AGENT', 'ADMIN'].includes(normalizedRole)
  if (activeOffer.offer_kind === 'COUNTER_OFFER') return normalizedRole === 'CLIENT'
  return false
}

export function normalizeCrmStage(status: string): CrmStage {
  if (status === 'CONTACTED') return 'QUALIFIED'
  if (status === 'CLOSED') return 'CONTRACT'
  return CRM_STAGES.includes(status as CrmStage) ? status as CrmStage : 'NEW'
}

export function listingQuality(property: WorkspaceProperty) {
  const quality = getPublishedPropertyQuality(property)
  return {
    score: quality.score,
    label: quality.label,
    issues: quality.issues,
    recommendations: quality.recommendations,
    nextAction: quality.nextAction,
    criteria: quality.criteria,
  }
}
