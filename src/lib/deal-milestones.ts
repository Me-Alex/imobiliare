import {
  relationOne, summarizeDealRequirements,
  type DealRoom, type DealStage,
} from '@/lib/transaction-workspace-core'
import { escapeIcsText, foldIcsLine, isRealDate } from '@/lib/viewing-day-planner'

/**
 * Deal milestones (Phase 46): configurable milestone templates on the
 * transaction case file, with honest reminders.
 *
 * Data reality (inventoried 2026-12-30): the case file already has an
 * evidence-derived checklist (`buildCaseChecklist`, Phase 3) and
 * document-requirement templates (Phase 14), plus a single next-step
 * field on deal_rooms. There was no milestone list: no per-deal dated
 * steps a team can configure, assign and track. Alert delivery still
 * has no decided email provider/scheduler (`docs/alert-delivery.md`),
 * so no honest automatic reminder channel exists.
 *
 * Honesty rules:
 * - A milestone shows done only two ways, always labelled: (a) derived
 *   at read time from a real record in the dosar (evidence key), or
 *   (b) a manual confirmation stored with who/when — labelled manual,
 *   never presented as verified. Evidence is never written back as a
 *   stored "done"; if the record stops satisfying it (e.g. a document
 *   is later rejected), the milestone honestly stops showing done.
 * - Templates are orientative suggestions, not legal advice and not a
 *   statement of what a notary/bank requires. Applying one only
 *   creates pending rows with dates the user chose (anchor + editable
 *   offsets); nothing is created already done.
 * - No scheduler: the due list is computed when the dosar opens.
 *   Reminders are user-driven only — a downloadable .ics (static copy)
 *   and a copyable text. Nothing is emailed/pushed/messaged by HQS.
 */

export const MILESTONE_TEMPLATE_KINDS = ['sale', 'rent', 'credit'] as const
export type MilestoneTemplateKind = (typeof MILESTONE_TEMPLATE_KINDS)[number]

export const MILESTONE_TEMPLATE_LABELS: Record<MilestoneTemplateKind, string> = {
  sale: 'Vânzare-cumpărare',
  rent: 'Închiriere',
  credit: 'Cumpărare cu credit',
}

export const MILESTONE_DISCLAIMER =
  'Repere orientative, cu caracter de informare generală — nu sunt '
  + 'consultanță juridică și nu garantează pașii sau termenele necesare '
  + 'în cazul tău. Termenele reale le confirmă părțile, notarul sau '
  + 'banca; ajustează datele și responsabilii înainte de adăugare.'

export const MILESTONE_HONESTY =
  'Un reper apare finalizat doar pe baza unei înregistrări din dosar '
  + '(etichetat ca atare) sau a unei confirmări manuale (etichetată '
  + '„confirmat manual”, cu autor și dată). Lista de scadențe se '
  + 'calculează când deschizi dosarul; nu există mementouri automate '
  + 'prin email sau notificări. Poți descărca un fișier .ics pentru '
  + 'calendarul tău (o copie statică: modificările ulterioare de aici '
  + 'nu o actualizează) sau copia un text de reamintire pe care îl '
  + 'trimiți tu.'

export type MilestoneResponsibleRole = 'CLIENT' | 'OWNER' | 'AGENT'
export const MILESTONE_ROLE_LABELS: Record<MilestoneResponsibleRole, string> = {
  CLIENT: 'Client', OWNER: 'Proprietar', AGENT: 'Agent',
}

/** Evidence in the dosar a milestone can be tied to (derived, never stored). */
export const MILESTONE_EVIDENCE_KEYS = [
  'viewing_completed',
  'feedback_recorded',
  'offer_accepted',
  'documents_complete',
  'signatures_complete',
  'closed_won',
] as const
export type MilestoneEvidenceKey = (typeof MILESTONE_EVIDENCE_KEYS)[number]

export const MILESTONE_EVIDENCE_LABELS: Record<MilestoneEvidenceKey, string> = {
  viewing_completed: 'vizionare încheiată înregistrată în dosar',
  feedback_recorded: 'feedback după vizionare înregistrat în dosar',
  offer_accepted: 'ofertă acceptată înregistrată în dosar',
  documents_complete: 'toate documentele cerute finalizate în dosar',
  signatures_complete: 'documente finalizate, fără semnături în așteptare',
  closed_won: 'dosar marcat finalizat (etapa Finalizat)',
}

export interface MilestoneTemplateItem {
  /** Stable per-template key; unique per deal once applied. */
  key: string
  title: string
  stage: DealStage
  responsibleRole: MilestoneResponsibleRole
  /** Suggested days from the anchor date the user picks; editable. */
  offsetDays: number
  evidenceKey: MilestoneEvidenceKey | null
  note: string
}

const item = (
  key: string, title: string, stage: DealStage,
  responsibleRole: MilestoneResponsibleRole, offsetDays: number,
  evidenceKey: MilestoneEvidenceKey | null, note: string,
): MilestoneTemplateItem => ({ key, title, stage, responsibleRole, offsetDays, evidenceKey, note })

export const MILESTONE_TEMPLATES: Record<MilestoneTemplateKind, readonly MilestoneTemplateItem[]> = {
  sale: [
    item('viewing', 'Vizionare efectuată', 'VIEWING', 'AGENT', 0, 'viewing_completed', 'Se bifează din înregistrarea vizionării încheiate.'),
    item('feedback', 'Decizia clientului după vizionare', 'VIEWING', 'CLIENT', 1, 'feedback_recorded', 'Se bifează din feedbackul înregistrat după vizită.'),
    item('offer_accepted', 'Ofertă acceptată', 'OFFER', 'AGENT', 3, 'offer_accepted', 'Se bifează din oferta acceptată în dosar; contractul se încheie separat.'),
    item('documents', 'Documente complete', 'CONTRACT', 'OWNER', 10, 'documents_complete', 'Se bifează când toate documentele cerute în dosar sunt finalizate.'),
    item('notary_appointment', 'Programare la notar confirmată de părți', 'CONTRACT', 'AGENT', 14, null, 'Confirmare manuală: platforma nu verifică programarea la notar.'),
    item('signing', 'Semnare contract', 'CONTRACT', 'AGENT', 21, null, 'Confirmare manuală după semnare; semnarea în platformă nu este semnătură calificată.'),
    item('handover', 'Predare imobil și chei', 'CLOSED_WON', 'OWNER', 24, null, 'Confirmare manuală la predare, de regulă cu proces-verbal.'),
    item('closed', 'Dosar finalizat', 'CLOSED_WON', 'AGENT', 25, 'closed_won', 'Se bifează din etapa dosarului, marcată de agent.'),
  ],
  rent: [
    item('viewing', 'Vizionare efectuată', 'VIEWING', 'AGENT', 0, 'viewing_completed', 'Se bifează din înregistrarea vizionării încheiate.'),
    item('feedback', 'Decizia clientului după vizionare', 'VIEWING', 'CLIENT', 1, 'feedback_recorded', 'Se bifează din feedbackul înregistrat după vizită.'),
    item('offer_accepted', 'Ofertă de închiriere acceptată', 'OFFER', 'AGENT', 3, 'offer_accepted', 'Se bifează din oferta acceptată în dosar.'),
    item('documents', 'Documente complete', 'CONTRACT', 'CLIENT', 7, 'documents_complete', 'Se bifează când toate documentele cerute în dosar sunt finalizate.'),
    item('signing', 'Semnare contract de închiriere', 'CONTRACT', 'AGENT', 10, null, 'Confirmare manuală după semnare.'),
    item('deposit_recorded', 'Garanție și primă chirie notate ca primite', 'CONTRACT', 'OWNER', 11, null, 'Confirmare manuală a proprietarului; platforma nu procesează și nu verifică plăți.'),
    item('handover', 'Predare imobil, chei și contoare', 'CLOSED_WON', 'OWNER', 12, null, 'Confirmare manuală la predare, de regulă cu proces-verbal.'),
    item('closed', 'Dosar finalizat', 'CLOSED_WON', 'AGENT', 13, 'closed_won', 'Se bifează din etapa dosarului, marcată de agent.'),
  ],
  credit: [
    item('viewing', 'Vizionare efectuată', 'VIEWING', 'AGENT', 0, 'viewing_completed', 'Se bifează din înregistrarea vizionării încheiate.'),
    item('offer_accepted', 'Ofertă acceptată', 'OFFER', 'AGENT', 3, 'offer_accepted', 'Se bifează din oferta acceptată în dosar.'),
    item('bank_file', 'Dosar de credit depus la bancă', 'CONTRACT', 'CLIENT', 10, null, 'Confirmare manuală; banca stabilește lista exactă de acte.'),
    item('valuation', 'Raport de evaluare primit', 'CONTRACT', 'CLIENT', 20, null, 'Confirmare manuală; evaluatorul este agreat de bancă.'),
    item('bank_approval', 'Aprobare credit primită de la bancă', 'CONTRACT', 'CLIENT', 30, null, 'Confirmare manuală; platforma nu primește răspunsul băncii.'),
    item('documents', 'Documente complete', 'CONTRACT', 'OWNER', 35, 'documents_complete', 'Se bifează când toate documentele cerute în dosar sunt finalizate.'),
    item('notary_appointment', 'Programare la notar confirmată de părți', 'CONTRACT', 'AGENT', 40, null, 'Confirmare manuală: platforma nu verifică programarea la notar.'),
    item('signing', 'Semnare contract și ipotecă', 'CONTRACT', 'AGENT', 45, null, 'Confirmare manuală după semnare la notar.'),
    item('handover', 'Predare imobil și chei', 'CLOSED_WON', 'OWNER', 48, null, 'Confirmare manuală la predare, de regulă cu proces-verbal.'),
    item('closed', 'Dosar finalizat', 'CLOSED_WON', 'AGENT', 49, 'closed_won', 'Se bifează din etapa dosarului, marcată de agent.'),
  ],
}

export const MILESTONE_TITLE_MAX = 160
export const MILESTONE_NOTE_MAX = 500
export const MILESTONE_OFFSET_MIN = -365
export const MILESTONE_OFFSET_MAX = 730
/** Due list window: overdue plus due within this many days. */
export const MILESTONE_DUE_SOON_DAYS = 7

export type MilestoneStatus = 'pending' | 'done' | 'skipped'

/** One milestone row exactly as stored (explicit shape). */
export interface DealMilestoneRow {
  id: string
  deal_id: string
  template_kind: MilestoneTemplateKind | null
  template_key: string | null
  title: string
  stage: DealStage | null
  responsible_role: MilestoneResponsibleRole | null
  due_date: string | null
  status: MilestoneStatus
  evidence_key: MilestoneEvidenceKey | null
  note: string | null
  sort_order: number
  created_by: string | null
  completed_by: string | null
  completed_at: string | null
  /** Only 'manual' is ever stored; evidence completion is derived. */
  completion_source: 'manual' | null
  completion_note: string | null
  created_at: string
  updated_at: string
}

export interface DealMilestone {
  id: string
  dealId: string
  templateKind: MilestoneTemplateKind | null
  templateKey: string | null
  title: string
  stage: DealStage | null
  responsibleRole: MilestoneResponsibleRole | null
  dueDate: string | null
  status: MilestoneStatus
  evidenceKey: MilestoneEvidenceKey | null
  note: string | null
  sortOrder: number
  createdBy: string | null
  completedBy: string | null
  completedAt: string | null
  completionNote: string | null
  createdAt: string
  updatedAt: string
}

const STAGES = new Set<string>(['NEW', 'QUALIFIED', 'VIEWING', 'OFFER', 'CONTRACT', 'CLOSED_WON', 'CLOSED_LOST'])
const ROLES = new Set<string>(['CLIENT', 'OWNER', 'AGENT'])
const EVIDENCE = new Set<string>(MILESTONE_EVIDENCE_KEYS)
const KINDS = new Set<string>(MILESTONE_TEMPLATE_KINDS)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

/**
 * Normalise stored rows, dropping invalid ones instead of repairing
 * them (the caller states how many were dropped). A stored "done"
 * without manual who/when is invalid and dropped, never shown done.
 */
export function normalizeMilestoneRows(rows: readonly unknown[]): {
  milestones: DealMilestone[]
  dropped: number
} {
  const milestones: DealMilestone[] = []
  let dropped = 0
  for (const row of rows) {
    if (!isRecord(row)) { dropped += 1; continue }
    const id = str(row.id)
    const dealId = str(row.deal_id)
    const title = str(row.title)
    const status = row.status
    const dueDate = row.due_date == null ? null : str(row.due_date)
    const valid = id && dealId && title && title.trim().length <= MILESTONE_TITLE_MAX
      && (status === 'pending' || status === 'done' || status === 'skipped')
      && (row.due_date == null || (dueDate !== null && isRealDate(dueDate)))
      && (row.stage == null || (typeof row.stage === 'string' && STAGES.has(row.stage)))
      && (row.responsible_role == null
        || (typeof row.responsible_role === 'string' && ROLES.has(row.responsible_role)))
      && (row.evidence_key == null
        || (typeof row.evidence_key === 'string' && EVIDENCE.has(row.evidence_key)))
      && (row.template_kind == null
        || (typeof row.template_kind === 'string' && KINDS.has(row.template_kind)))
      && (status !== 'done'
        || (row.completion_source === 'manual' && str(row.completed_by) && str(row.completed_at)))
      && (status === 'done' || (row.completed_by == null && row.completed_at == null
        && row.completion_source == null))
    if (!valid) { dropped += 1; continue }
    milestones.push({
      id, dealId,
      templateKind: (row.template_kind as MilestoneTemplateKind | null) ?? null,
      templateKey: str(row.template_key),
      title: title.trim(),
      stage: (row.stage as DealStage | null) ?? null,
      responsibleRole: (row.responsible_role as MilestoneResponsibleRole | null) ?? null,
      dueDate,
      status: status as MilestoneStatus,
      evidenceKey: (row.evidence_key as MilestoneEvidenceKey | null) ?? null,
      note: str(row.note),
      sortOrder: typeof row.sort_order === 'number' && Number.isFinite(row.sort_order)
        ? row.sort_order : 0,
      createdBy: str(row.created_by),
      completedBy: str(row.completed_by),
      completedAt: str(row.completed_at),
      completionNote: str(row.completion_note),
      createdAt: str(row.created_at) ?? '',
      updatedAt: str(row.updated_at) ?? '',
    })
  }
  milestones.sort((a, b) => a.sortOrder - b.sortOrder
    || (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31')
    || a.title.localeCompare(b.title, 'ro'))
  return { milestones, dropped }
}

export function addDays(date: string, days: number): string {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export interface MilestoneInsertRow {
  deal_id: string
  template_kind: MilestoneTemplateKind | null
  template_key: string | null
  title: string
  stage: DealStage | null
  responsible_role: MilestoneResponsibleRole | null
  due_date: string | null
  status: 'pending'
  evidence_key: MilestoneEvidenceKey | null
  note: string | null
  sort_order: number
  created_by: string
}

/**
 * Plan template inserts for the selected items only, with the user's
 * anchor date and per-item offset overrides. Items already in the deal
 * (same template kind+key, any state) and items with an invalid offset
 * are skipped and reported, never silently repaired or duplicated.
 * New rows start pending — even when the evidence already exists, the
 * done state is derived at read time, not stored.
 */
export function planTemplateMilestones(input: {
  kind: MilestoneTemplateKind
  selectedKeys: readonly string[]
  /** Per-key offset overrides; absent keys use the template suggestion. */
  offsets?: Readonly<Record<string, number>>
  anchorDate: string
  existing: readonly Pick<DealMilestone, 'templateKind' | 'templateKey'>[]
  dealId: string
  createdBy: string
  sortOrderStart?: number
}): { rows: MilestoneInsertRow[]; skippedKeys: string[] } {
  const selected = new Set(input.selectedKeys)
  const existing = new Set(input.existing
    .filter(m => m.templateKind === input.kind && m.templateKey)
    .map(m => m.templateKey as string))
  const rows: MilestoneInsertRow[] = []
  const skippedKeys: string[] = []
  if (!isRealDate(input.anchorDate)) {
    return { rows, skippedKeys: [...selected] }
  }
  MILESTONE_TEMPLATES[input.kind].forEach((templateItem, index) => {
    if (!selected.has(templateItem.key)) return
    const offset = input.offsets?.[templateItem.key] ?? templateItem.offsetDays
    if (existing.has(templateItem.key)
      || !Number.isInteger(offset)
      || offset < MILESTONE_OFFSET_MIN || offset > MILESTONE_OFFSET_MAX) {
      skippedKeys.push(templateItem.key)
      return
    }
    rows.push({
      deal_id: input.dealId,
      template_kind: input.kind,
      template_key: templateItem.key,
      title: templateItem.title,
      stage: templateItem.stage,
      responsible_role: templateItem.responsibleRole,
      due_date: addDays(input.anchorDate, offset),
      status: 'pending',
      evidence_key: templateItem.evidenceKey,
      note: templateItem.note,
      sort_order: (input.sortOrderStart ?? 0) + index,
      created_by: input.createdBy,
    })
  })
  return { rows, skippedKeys }
}

export interface MilestoneDraft {
  title: string
  stage: DealStage | null
  responsibleRole: MilestoneResponsibleRole | null
  dueDate: string | null
  note: string | null
}

export function validateMilestoneDraft(draft: MilestoneDraft): { ok: true } | { ok: false; error: string } {
  const title = draft.title.trim()
  if (!title) return { ok: false, error: 'Dă un titlu reperului.' }
  if (title.length > MILESTONE_TITLE_MAX) {
    return { ok: false, error: `Titlul poate avea cel mult ${MILESTONE_TITLE_MAX} de caractere.` }
  }
  if (draft.dueDate !== null && !isRealDate(draft.dueDate)) {
    return { ok: false, error: 'Data scadenței nu este o dată validă.' }
  }
  if (draft.note !== null && draft.note.length > MILESTONE_NOTE_MAX) {
    return { ok: false, error: `Nota poate avea cel mult ${MILESTONE_NOTE_MAX} de caractere.` }
  }
  return { ok: true }
}

/** Mirror of the RLS write rule: admin or the room's agent only. */
export function canManageMilestones(input: {
  role: string
  userId: string
  room: Pick<DealRoom, 'agent_id'>
}): boolean {
  return input.role === 'ADMIN' || input.room.agent_id === input.userId
}

export type MilestoneEvidenceState = Record<MilestoneEvidenceKey, boolean>

/** What the dosar records actually prove right now. */
export function milestoneEvidence(room: DealRoom): MilestoneEvidenceState {
  const visits = (room.deal_appointments || [])
    .map(link => relationOne(link.appointments)).filter(Boolean)
  const summary = summarizeDealRequirements(room.deal_document_requirements || [])
  return {
    viewing_completed: visits.some(visit => visit && ['COMPLETED', 'DONE'].includes(visit.status)),
    feedback_recorded: visits.some(visit => visit
      && (visit.feedback || visit.rating != null || visit.would_proceed != null)),
    offer_accepted: (room.property_offers || []).some(offer => offer.status === 'ACCEPTED'),
    documents_complete: summary.total > 0 && summary.complete === summary.total,
    signatures_complete: summary.total > 0 && summary.complete === summary.total
      && summary.signatures === 0,
    closed_won: room.stage === 'CLOSED_WON' || room.status === 'CLOSED_WON',
  }
}

export type MilestoneDisplayState =
  | 'done_evidence' | 'done_manual' | 'skipped'
  | 'overdue' | 'due_today' | 'due_soon' | 'upcoming' | 'no_date'

export const MILESTONE_STATE_LABELS: Record<MilestoneDisplayState, string> = {
  done_evidence: 'Finalizat — din înregistrarea din dosar',
  done_manual: 'Finalizat — confirmat manual',
  skipped: 'Sărit (manual)',
  overdue: 'Scadență depășită',
  due_today: 'Scadent azi',
  due_soon: 'Scadent în curând',
  upcoming: 'Urmează',
  no_date: 'Fără scadență',
}

export interface MilestoneDisplay {
  state: MilestoneDisplayState
  label: string
  detail: string
}

/**
 * Display state, evidence first: a satisfied evidence key shows done
 * from the record even if the stored row is pending/skipped, and an
 * unsatisfied one never borrows the record's authority — a stored done
 * is then shown as exactly what it is, a manual confirmation.
 */
export function milestoneDisplay(
  milestone: DealMilestone,
  evidence: MilestoneEvidenceState,
  today: string,
): MilestoneDisplay {
  if (milestone.evidenceKey && evidence[milestone.evidenceKey]) {
    return {
      state: 'done_evidence',
      label: MILESTONE_STATE_LABELS.done_evidence,
      detail: `Baza: ${MILESTONE_EVIDENCE_LABELS[milestone.evidenceKey]}.`
        + (milestone.status === 'skipped'
          ? ' Reperul fusese marcat manual ca sărit, dar înregistrarea există.'
          : ''),
    }
  }
  if (milestone.status === 'done') {
    return {
      state: 'done_manual',
      label: MILESTONE_STATE_LABELS.done_manual,
      detail: 'Confirmare manuală, neverificată de platformă'
        + (milestone.completedAt ? ` · ${milestone.completedAt.slice(0, 10)}` : '')
        + (milestone.completionNote ? ` · ${milestone.completionNote}` : '')
        + (milestone.evidenceKey
          ? ` Înregistrarea din dosar (${MILESTONE_EVIDENCE_LABELS[milestone.evidenceKey]}) nu confirmă încă acest reper.`
          : ''),
    }
  }
  if (milestone.status === 'skipped') {
    return {
      state: 'skipped', label: MILESTONE_STATE_LABELS.skipped,
      detail: 'Marcat manual ca neaplicabil pentru acest dosar.',
    }
  }
  if (!milestone.dueDate) {
    return {
      state: 'no_date', label: MILESTONE_STATE_LABELS.no_date,
      detail: 'Fără dată de scadență setată.',
    }
  }
  const state: MilestoneDisplayState = milestone.dueDate < today ? 'overdue'
    : milestone.dueDate === today ? 'due_today'
      : milestone.dueDate <= addDays(today, MILESTONE_DUE_SOON_DAYS) ? 'due_soon'
        : 'upcoming'
  return {
    state,
    label: MILESTONE_STATE_LABELS[state],
    detail: state === 'overdue'
      ? `Scadența (${milestone.dueDate}) a trecut și reperul nu este confirmat. Dacă s-a întâmplat deja, confirmă-l manual.`
      : `Scadență: ${milestone.dueDate}.`,
  }
}

export function isMilestoneOpen(
  milestone: DealMilestone,
  evidence: MilestoneEvidenceState,
): boolean {
  return milestone.status === 'pending'
    && !(milestone.evidenceKey && evidence[milestone.evidenceKey])
}

/** On-open due list: open milestones overdue or due within the window. */
export function milestoneDueList(
  milestones: readonly DealMilestone[],
  evidence: MilestoneEvidenceState,
  today: string,
): DealMilestone[] {
  const horizon = addDays(today, MILESTONE_DUE_SOON_DAYS)
  return milestones
    .filter(m => isMilestoneOpen(m, evidence) && m.dueDate !== null && m.dueDate <= horizon)
    .sort((a, b) => (a.dueDate as string).localeCompare(b.dueDate as string)
      || a.sortOrder - b.sortOrder)
}

export interface MilestoneSummary {
  total: number
  doneEvidence: number
  doneManual: number
  skipped: number
  open: number
  overdue: number
}

export function summarizeMilestones(
  milestones: readonly DealMilestone[],
  evidence: MilestoneEvidenceState,
  today: string,
): MilestoneSummary {
  const summary: MilestoneSummary = {
    total: milestones.length, doneEvidence: 0, doneManual: 0,
    skipped: 0, open: 0, overdue: 0,
  }
  for (const milestone of milestones) {
    const { state } = milestoneDisplay(milestone, evidence, today)
    if (state === 'done_evidence') summary.doneEvidence += 1
    else if (state === 'done_manual') summary.doneManual += 1
    else if (state === 'skipped') summary.skipped += 1
    else {
      summary.open += 1
      if (state === 'overdue') summary.overdue += 1
    }
  }
  return summary
}

export interface MilestoneIcsResult {
  ics: string
  included: number
  /** Open milestones whose due date already passed (no useful event). */
  excludedPast: number
  /** Open milestones without a due date. */
  excludedNoDate: number
}

/**
 * All-day .ics events for open milestones due today or later, with a
 * one-day-before alarm the importing calendar may or may not honour.
 * Static copy: re-download after edits; nothing syncs back and HQS
 * sends no reminder.
 */
export function buildMilestoneIcs(
  milestones: readonly DealMilestone[],
  evidence: MilestoneEvidenceState,
  today: string,
  dealTitle: string,
  now: Date = new Date(),
): MilestoneIcsResult {
  const open = milestones.filter(m => isMilestoneOpen(m, evidence))
  const upcoming = open
    .filter(m => m.dueDate !== null && m.dueDate >= today)
    .sort((a, b) => (a.dueDate as string).localeCompare(b.dueDate as string))
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HQS Imobiliare//Repere tranzacție//RO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ]
  for (const milestone of upcoming) {
    const due = milestone.dueDate as string
    const summary = `Reper tranzacție: ${milestone.title} — ${dealTitle}`
    const description = [
      milestone.responsibleRole
        ? `Responsabil notat în dosar: ${MILESTONE_ROLE_LABELS[milestone.responsibleRole]}` : '',
      milestone.note ?? '',
      'Reper din dosarul HQS Imobiliare, exportat manual în calendar. '
      + 'HQS nu trimite mementouri automate; copia din calendar nu se '
      + 'actualizează când reperul se schimbă în dosar.',
    ].filter(Boolean).join('\n')
    lines.push(
      'BEGIN:VEVENT',
      `UID:deal-milestone-${milestone.id}@hqsimobiliare.ro`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${due.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${addDays(due, 1).replace(/-/g, '')}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(description)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(summary)}`,
      'TRIGGER:-P1D',
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return {
    ics: `${lines.map(foldIcsLine).join('\r\n')}\r\n`,
    included: upcoming.length,
    excludedPast: open.filter(m => m.dueDate !== null && m.dueDate < today).length,
    excludedNoDate: open.filter(m => m.dueDate === null).length,
  }
}

/**
 * Copyable reminder text the user sends themselves. HQS does not send
 * it; the wording asks rather than accuses, because an unconfirmed
 * milestone may already have happened off-platform.
 */
export function milestoneReminderText(milestone: DealMilestone, dealTitle: string): string {
  const due = milestone.dueDate ? `, cu scadența la ${milestone.dueDate}` : ''
  return [
    'Bună ziua,',
    `vă reamintesc de reperul „${milestone.title}” din tranzacția ${dealTitle}${due}.`,
    'Dacă s-a rezolvat deja, vă rog să-mi confirmați, ca să actualizez dosarul.',
    'Mulțumesc!',
  ].join('\n')
}

/** Pre-migration grace: table absent until the 22nd queued migration runs. */
export function isDealMilestonesMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  const message = typeof record.message === 'string' ? record.message : ''
  return (
    record.code === '42P01'
    || record.code === 'PGRST205'
    || /deal_milestones/.test(message)
  )
}
