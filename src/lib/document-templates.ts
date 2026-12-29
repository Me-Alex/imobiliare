import {
  getDealRequirementState, relationOne,
  type DealRequirement, type DealRoom,
} from '@/lib/transaction-workspace-core'

/**
 * Transaction document checklists (Phase 14) — general information only.
 *
 * Data reality (inventoried 2026-12-29): real requirements live in
 * `deal_document_requirements` (unique per deal + document_type, status
 * REQUIRED/UPLOADED/UNDER_REVIEW/APPROVED/REJECTED/WAIVED, optional link
 * to a real `client_documents` row). Six types are seeded per deal by
 * `private.seed_deal_requirements` and more are synced from uploaded
 * documents by `private.sync_deal_document_requirement`; until now there
 * was no UI to add a requirement. Insert RLS allows only an admin or the
 * room's agent — this module mirrors that and never widens it.
 *
 * Honesty rules: a template is a *suggestion*. Nothing here is legal
 * advice or a statement of what the law, a notary, or a bank requires in
 * a specific case; items are labelled by source and framed as commonly
 * requested. Adding a template item only creates a REQUIRED requirement
 * record — it is never marked done. In this view an item counts as done
 * only when a real document record is linked AND that record/requirement
 * is complete; WAIVED/APPROVED without a linked document is shown as
 * exactly that, not as done.
 */

export const DOCUMENT_TEMPLATE_DISCLAIMER =
  'Listă orientativă, cu caracter de informare generală — nu este consultanță juridică și nu garantează că acestea sunt documentele necesare în cazul tău. Lista exactă o confirmă notarul, banca sau avocatul, în funcție de tranzacție; verifică cu ei înainte să te bazezi pe această listă.'

export type DocumentTemplateKind = 'sale' | 'rent' | 'credit'

export const DOCUMENT_TEMPLATE_LABELS: Record<DocumentTemplateKind, string> = {
  sale: 'Vânzare-cumpărare',
  rent: 'Închiriere',
  credit: 'Cumpărare cu credit',
}

/** Who the suggestion comes from — shown next to every item. */
export type DocumentTemplateSource = 'platform' | 'general'

export const DOCUMENT_TEMPLATE_SOURCE_LABELS: Record<DocumentTemplateSource, string> = {
  platform: 'tip deja folosit în dosarele platformei',
  general: 'informare generală: cerut frecvent, de confirmat în cazul concret',
}

export interface DocumentTemplateItem {
  /** Matches deal_document_requirements.document_type. */
  documentType: string
  label: string
  responsibleRole: 'CLIENT' | 'OWNER' | 'AGENT'
  source: DocumentTemplateSource
  /** Why it is commonly asked for; conditional items say so. */
  note: string
}

const item = (
  documentType: string, label: string,
  responsibleRole: DocumentTemplateItem['responsibleRole'],
  source: DocumentTemplateSource, note: string,
): DocumentTemplateItem => ({ documentType, label, responsibleRole, source, note })

/**
 * `platform` items reuse the exact document_type/label pairs the seed and
 * sync functions already create, so a template row merges with the real
 * requirement instead of duplicating it. `general` items are new types an
 * agent/admin may choose to add; they carry no claim of legal necessity.
 */
export const DOCUMENT_TEMPLATES: Record<DocumentTemplateKind, readonly DocumentTemplateItem[]> = {
  sale: [
    item('client_identity', 'Act de identitate client', 'CLIENT', 'platform', 'Identificarea cumpărătorului la semnare.'),
    item('owner_identity', 'Act de identitate proprietar', 'OWNER', 'general', 'Cerut frecvent pentru identificarea vânzătorului; dacă proprietarul este căsătorit sau reprezentat, notarul poate cere și alte acte.'),
    item('ownership_title', 'Act de proprietate', 'OWNER', 'platform', 'Dovada dreptului de proprietate al vânzătorului.'),
    item('land_registry_excerpt', 'Extras de carte funciară pentru informare', 'OWNER', 'platform', 'Situația juridică a imobilului; pentru autentificare, notarul obține de regulă un extras de autentificare.'),
    item('cadastral_documentation', 'Documentație cadastrală / releveu', 'OWNER', 'general', 'Cerută frecvent când imobilul nu este intabulat sau datele cadastrale trebuie actualizate.'),
    item('fiscal_certificate', 'Certificat fiscal', 'OWNER', 'platform', 'Situația datoriilor locale ale vânzătorului pentru imobil.'),
    item('owners_association_certificate', 'Adeverință de la asociația de proprietari', 'OWNER', 'general', 'Dacă imobilul este într-un condominiu cu asociație; arată, de regulă, datoriile la întreținere.'),
    item('energy_certificate', 'Certificat de performanță energetică', 'OWNER', 'platform', 'Clasa energetică a imobilului.'),
    item('reservation_offer', 'Ofertă și rezervare', 'AGENT', 'platform', 'Dacă părțile au semnat o ofertă/rezervare în platformă.'),
    item('sale_promise', 'Antecontract de vânzare-cumpărare', 'AGENT', 'general', 'Doar dacă părțile aleg să semneze unul înainte de contractul final, de exemplu la plata unui avans.'),
  ],
  rent: [
    item('client_identity', 'Act de identitate client', 'CLIENT', 'platform', 'Identificarea chiriașului la semnare.'),
    item('owner_identity', 'Act de identitate proprietar', 'OWNER', 'general', 'Cerut frecvent pentru identificarea proprietarului.'),
    item('ownership_title', 'Act de proprietate', 'OWNER', 'platform', 'Dovada că proprietarul are dreptul să închirieze imobilul.'),
    item('land_registry_excerpt', 'Extras de carte funciară pentru informare', 'OWNER', 'platform', 'Dacă se dorește verificarea situației juridice a imobilului.'),
    item('energy_certificate', 'Certificat de performanță energetică', 'OWNER', 'platform', 'Clasa energetică a imobilului.'),
    item('rental_contract', 'Contract de închiriere', 'AGENT', 'platform', 'Contractul semnat de părți.'),
    item('handover_protocol', 'Proces-verbal de predare-primire', 'OWNER', 'platform', 'Starea imobilului, inventarul și citirile contoarelor la predare.'),
  ],
  credit: [
    item('client_identity', 'Act de identitate client', 'CLIENT', 'platform', 'Identificarea solicitantului de credit.'),
    item('income_proof', 'Dovada veniturilor', 'CLIENT', 'general', 'Băncile verifică frecvent veniturile (de exemplu adeverință de venit, extras de cont sau interogare ANAF cu acordul tău); lista exactă o dă banca.'),
    item('existing_obligations', 'Situația creditelor și obligațiilor existente', 'CLIENT', 'general', 'Dacă ai alte credite sau obligații, banca poate cere extrase sau dovezi ale acestora.'),
    item('down_payment_proof', 'Dovada avansului', 'CLIENT', 'general', 'Dacă ai plătit un avans, banca poate cere dovada plății.'),
    item('sale_promise', 'Antecontract de vânzare-cumpărare', 'AGENT', 'general', 'Cerut frecvent de bănci înainte de aprobarea finală, dacă părțile semnează unul.'),
    item('ownership_title', 'Act de proprietate', 'OWNER', 'platform', 'Dovada dreptului de proprietate al vânzătorului.'),
    item('land_registry_excerpt', 'Extras de carte funciară pentru informare', 'OWNER', 'platform', 'Situația juridică a imobilului oferit în garanție.'),
    item('cadastral_documentation', 'Documentație cadastrală / releveu', 'OWNER', 'general', 'Cerută frecvent pentru identificarea și evaluarea imobilului.'),
    item('fiscal_certificate', 'Certificat fiscal', 'OWNER', 'platform', 'Situația datoriilor locale pentru imobil.'),
    item('energy_certificate', 'Certificat de performanță energetică', 'OWNER', 'platform', 'Clasa energetică a imobilului.'),
    item('valuation_report', 'Raport de evaluare', 'CLIENT', 'general', 'Banca cere de regulă o evaluare a imobilului, făcută de un evaluator agreat de ea; cine îl comandă și plătește depinde de bancă.'),
  ],
}

/**
 * Preselect a template only from a known property transaction type.
 * Credit is never preselected: no record states how the purchase is
 * financed, so the user/agent chooses it explicitly.
 */
export function suggestedTemplateKind(transactionType?: string | null): DocumentTemplateKind | null {
  const value = String(transactionType || '').trim().toUpperCase()
  if (value === 'SALE') return 'sale'
  if (value === 'RENT') return 'rent'
  return null
}

export type TemplateRowState =
  | 'suggested'            // in the template, not yet a requirement record
  | 'missing'              // requirement exists, no document received
  | 'received'             // document received / awaiting signature or review
  | 'done'                 // real document record linked and complete
  | 'blocked'              // rejected/expired document or requirement
  | 'waived-no-document'   // requirement waived, no document linked
  | 'approved-no-document' // requirement approved, no document linked

export const TEMPLATE_ROW_STATE_LABELS: Record<TemplateRowState, string> = {
  suggested: 'Sugerat, neadăugat în dosar',
  missing: 'În dosar, document lipsă',
  received: 'Document primit, nefinalizat',
  done: 'Finalizat, cu document în dosar',
  blocked: 'Blocat, de corectat',
  'waived-no-document': 'Renunțat fără document asociat',
  'approved-no-document': 'Marcat aprobat fără document asociat — de verificat',
}

export interface TemplateChecklistRow {
  item: DocumentTemplateItem
  state: TemplateRowState
  requirementId: string | null
  /** True only when a real client_documents record is linked. */
  hasDocument: boolean
}

export interface TemplateChecklist {
  kind: DocumentTemplateKind
  rows: TemplateChecklistRow[]
  /** Real requirements in the deal that this template does not cover. */
  extraRequirements: DealRequirement[]
}

function rowState(requirement: DealRequirement | undefined): { state: TemplateRowState; hasDocument: boolean } {
  if (!requirement) return { state: 'suggested', hasDocument: false }
  const document = relationOne(requirement.client_documents)
  const hasDocument = Boolean(requirement.document_id || document)
  const bucket = getDealRequirementState(requirement).bucket
  if (bucket === 'blocked') return { state: 'blocked', hasDocument }
  if (!hasDocument && requirement.status === 'WAIVED') return { state: 'waived-no-document', hasDocument }
  if (!hasDocument && bucket === 'complete') return { state: 'approved-no-document', hasDocument }
  if (bucket === 'complete') return { state: 'done', hasDocument }
  if (bucket === 'received' || bucket === 'signing') return { state: 'received', hasDocument }
  return { state: 'missing', hasDocument }
}

/** Merge a template with the deal's real requirement records. */
export function buildTemplateChecklist(
  kind: DocumentTemplateKind,
  requirements: readonly DealRequirement[],
): TemplateChecklist {
  const byType = new Map(requirements.map(requirement => [requirement.document_type, requirement]))
  const rows = DOCUMENT_TEMPLATES[kind].map(templateItem => {
    const requirement = byType.get(templateItem.documentType)
    const { state, hasDocument } = rowState(requirement)
    return { item: templateItem, state, requirementId: requirement?.id ?? null, hasDocument }
  })
  const covered = new Set(DOCUMENT_TEMPLATES[kind].map(templateItem => templateItem.documentType))
  return { kind, rows, extraRequirements: requirements.filter(requirement => !covered.has(requirement.document_type)) }
}

/** Mirror of the insert RLS: admin, or the agent assigned to this room. */
export function canAddTemplateRequirements(input: {
  role: string
  userId: string
  room: Pick<DealRoom, 'agent_id'>
}): boolean {
  return input.role === 'ADMIN' || (Boolean(input.userId) && input.room.agent_id === input.userId)
}

/** Explicit row shape for a deal_document_requirements insert. */
export interface DealRequirementInsertRow {
  deal_id: string
  document_type: string
  label: string
  responsible_role: DocumentTemplateItem['responsibleRole']
  assigned_to: string | null
  requested_by: string
  status: 'REQUIRED'
  notes: string
}

/**
 * Plan inserts for the selected suggested items only. Items already in
 * the deal (any state) and unknown keys are skipped, so re-adding a
 * template never duplicates a requirement or resets its status. New
 * rows start REQUIRED with no document — never done.
 */
export function planTemplateAdditions(input: {
  kind: DocumentTemplateKind
  selectedTypes: readonly string[]
  requirements: readonly DealRequirement[]
  room: Pick<DealRoom, 'id' | 'primary_client_id' | 'owner_id' | 'agent_id'>
  requestedBy: string
}): DealRequirementInsertRow[] {
  const existing = new Set(input.requirements.map(requirement => requirement.document_type))
  const selected = new Set(input.selectedTypes)
  const assignee: Record<DocumentTemplateItem['responsibleRole'], string | null> = {
    CLIENT: input.room.primary_client_id ?? null,
    OWNER: input.room.owner_id ?? null,
    AGENT: input.room.agent_id ?? null,
  }
  return DOCUMENT_TEMPLATES[input.kind]
    .filter(templateItem => selected.has(templateItem.documentType) && !existing.has(templateItem.documentType))
    .map(templateItem => ({
      deal_id: input.room.id,
      document_type: templateItem.documentType,
      label: templateItem.label,
      responsible_role: templateItem.responsibleRole,
      assigned_to: assignee[templateItem.responsibleRole],
      requested_by: input.requestedBy,
      status: 'REQUIRED' as const,
      notes: `Adăugat din lista orientativă „${DOCUMENT_TEMPLATE_LABELS[input.kind]}” (${DOCUMENT_TEMPLATE_SOURCE_LABELS[templateItem.source]}). ${templateItem.note} ${DOCUMENT_TEMPLATE_DISCLAIMER}`,
    }))
}

/** Plain-text printable checklist: states as recorded, disclaimer included. */
export function formatPrintableChecklist(input: {
  kind: DocumentTemplateKind
  title: string
  requirements: readonly DealRequirement[]
  printedAt: string
}): string {
  const { rows, extraRequirements } = buildTemplateChecklist(input.kind, input.requirements)
  const lines = [
    `Listă de documente — ${DOCUMENT_TEMPLATE_LABELS[input.kind]}`,
    input.title,
    `Generată la ${input.printedAt} din dosarul de tranzacție HQS Imobiliare.`,
    '',
    ...rows.map(row =>
      `[${row.state === 'done' ? 'x' : ' '}] ${row.item.label} — ${TEMPLATE_ROW_STATE_LABELS[row.state]} (${DOCUMENT_TEMPLATE_SOURCE_LABELS[row.item.source]})`),
  ]
  if (extraRequirements.length) {
    lines.push('', 'Alte documente deja în dosar, în afara acestei liste orientative:')
    for (const requirement of extraRequirements) {
      const { state } = rowState(requirement)
      lines.push(`[${state === 'done' ? 'x' : ' '}] ${requirement.label} — ${TEMPLATE_ROW_STATE_LABELS[state]}`)
    }
  }
  lines.push('', DOCUMENT_TEMPLATE_DISCLAIMER)
  return lines.join('\n')
}
