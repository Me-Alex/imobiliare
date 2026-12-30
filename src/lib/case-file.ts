import { getStatusLabel, formatTransactionMoney } from '@/lib/presentation'
import {
  getDealRequirementState, relationOne, summarizeDealRequirements,
  type DealRoom, type DealStage,
} from '@/lib/transaction-workspace'

/**
 * Transaction case-file derivation (Phase 3 slice 5).
 *
 * Data reality (inventoried 2026-12-28): deals are real Supabase rows
 * (deal_rooms + deal_appointments + property_offers +
 * deal_document_requirements/client_documents/document_signers +
 * deal_events). There is NO per-deal messaging table and NO qualified
 * e-signature provider — signing is in-platform click-to-sign
 * (lib/documents/e-signature.ts is an interface + mock). This module only
 * merges evidence that exists; steps without evidence are upcoming
 * checklist items, never fabricated history.
 */

export const STAGE_LABELS: Record<DealStage, string> = {
  NEW: 'Nou', QUALIFIED: 'Calificat', VIEWING: 'Vizionare', OFFER: 'Ofertă',
  CONTRACT: 'Contract', CLOSED_WON: 'Finalizat', CLOSED_LOST: 'Închis',
}

export type TimelineKind = 'dosar' | 'vizionare' | 'feedback' | 'oferta' | 'document' | 'semnatura' | 'eveniment'

export interface TimelineEntry {
  id: string
  kind: TimelineKind
  /** ISO timestamp of the real event. */
  at: string
  title: string
  detail?: string
}

export const TIMELINE_KIND_LABELS: Record<TimelineKind, string> = {
  dosar: 'Dosar', vizionare: 'Vizionare', feedback: 'Feedback',
  oferta: 'Ofertă', document: 'Document', semnatura: 'Semnătură', eveniment: 'Jurnal',
}

function validTime(value?: string | null): number | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

/** Chronological (newest first) merge of every dated piece of evidence. */
export function buildCaseTimeline(room: DealRoom): TimelineEntry[] {
  const entries: TimelineEntry[] = []
  const push = (entry: TimelineEntry) => { if (validTime(entry.at) !== null) entries.push(entry) }

  push({ id: `room-${room.id}`, kind: 'dosar', at: room.created_at, title: 'Dosarul de tranzacție a fost deschis' })

  for (const link of room.deal_appointments || []) {
    const visit = relationOne(link.appointments)
    if (!visit) continue
    push({
      id: `visit-req-${visit.id}`, kind: 'vizionare', at: visit.requested_at,
      title: 'Vizionare solicitată',
      detail: visit.start_at ? `Programată pentru ${new Date(visit.start_at).toLocaleString('ro-RO')}` : undefined,
    })
    if (visit.checked_in_at) push({ id: `visit-in-${visit.id}`, kind: 'vizionare', at: visit.checked_in_at, title: 'Prezență confirmată la vizionare' })
    if (visit.completed_at) push({
      id: `visit-done-${visit.id}`, kind: 'vizionare', at: visit.completed_at,
      title: 'Vizionare încheiată', detail: getStatusLabel(visit.status),
    })
    if (visit.feedback || visit.rating != null || visit.would_proceed != null) {
      push({
        id: `visit-fb-${visit.id}`, kind: 'feedback',
        at: visit.completed_at || visit.start_at || visit.requested_at,
        title: visit.would_proceed === true ? 'Clientul vrea să continue'
          : visit.would_proceed === false ? 'Clientul nu vrea să continue' : 'Feedback după vizionare',
        detail: [visit.rating != null ? `Notă ${visit.rating}/5` : null, visit.feedback].filter(Boolean).join(' · ') || undefined,
      })
    }
  }

  for (const offer of room.property_offers || []) {
    const amount = formatTransactionMoney(offer.offer_price, offer.currency)
    push({
      id: `offer-${offer.id}`, kind: 'oferta', at: offer.submitted_at || offer.created_at,
      title: `${offer.offer_kind === 'COUNTER_OFFER' ? 'Contraofertă' : 'Ofertă'}: ${amount}`,
      detail: [
        offer.expires_at ? `Valabilă până la ${new Date(offer.expires_at).toLocaleString('ro-RO')}` : null,
        offer.conditions || null,
        offer.notes || null,
      ].filter(Boolean).join(' · ') || undefined,
    })
    if (offer.updated_at && offer.updated_at !== (offer.submitted_at || offer.created_at)
      && ['ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED', 'COUNTERED'].includes(offer.status)) {
      push({
        id: `offer-status-${offer.id}`, kind: 'oferta', at: offer.updated_at,
        title: `${offer.offer_kind === 'COUNTER_OFFER' ? 'Contraoferta' : 'Oferta'} de ${amount}: ${getStatusLabel(offer.status).toLocaleLowerCase('ro')}`,
      })
    }
  }

  for (const requirement of room.deal_document_requirements || []) {
    const document = relationOne(requirement.client_documents)
    if (document?.signed_at) {
      push({ id: `doc-signed-${document.id}`, kind: 'semnatura', at: document.signed_at, title: `Document semnat: ${requirement.label}` })
    }
    for (const signer of document?.document_signers || []) {
      if (signer.status === 'SIGNED' && signer.signed_at) {
        push({ id: `signer-${signer.id}`, kind: 'semnatura', at: signer.signed_at, title: `Semnătură înregistrată: ${requirement.label}` })
      }
    }
  }

  for (const event of room.deal_events || []) {
    push({ id: `event-${event.id}`, kind: 'eveniment', at: event.created_at, title: event.summary })
  }

  const tieBreak: Record<TimelineKind, number> = {
    feedback: 0, semnatura: 1, oferta: 2, document: 3, vizionare: 4, eveniment: 5, dosar: 6,
  }
  return entries.sort((a, b) => (validTime(b.at) ?? 0) - (validTime(a.at) ?? 0) || tieBreak[a.kind] - tieBreak[b.kind])
}

/**
 * Most recent real activity timestamp, or null when nothing is dated.
 * `extraTimes` carries activity that lives outside the room record
 * (latest deal message, Phase 5 slice 5) without loading bodies here.
 */
export function caseLastActivity(room: DealRoom, extraTimes: Array<string | null | undefined> = []): string | null {
  const times = buildCaseTimeline(room).map(entry => validTime(entry.at)).filter((t): t is number => t !== null)
  const updated = validTime(room.updated_at)
  if (updated !== null) times.push(updated)
  for (const extra of extraTimes) {
    const time = validTime(extra)
    if (time !== null) times.push(time)
  }
  return times.length ? new Date(Math.max(...times)).toISOString() : null
}

export type ChecklistState = 'done' | 'current' | 'upcoming' | 'blocked' | 'skipped'

export interface ChecklistStep {
  key: string
  label: string
  state: ChecklistState
  detail: string
}

/**
 * The road ahead, derived from evidence only. A step is "done" only when
 * the underlying record exists; otherwise it stays upcoming/current.
 */
export function buildCaseChecklist(room: DealRoom): ChecklistStep[] {
  const visits = (room.deal_appointments || []).map(link => relationOne(link.appointments)).filter(Boolean)
  const completedVisit = visits.find(visit => visit && ['COMPLETED', 'DONE'].includes(visit.status))
  const feedbackVisit = visits.find(visit => visit && (visit.feedback || visit.rating != null || visit.would_proceed != null))
  const offers = room.property_offers || []
  const accepted = offers.some(offer => offer.status === 'ACCEPTED')
  const requirements = room.deal_document_requirements || []
  const summary = summarizeDealRequirements(requirements)
  const closed = ['CLOSED_WON', 'CLOSED_LOST'].includes(room.stage)
    || ['CLOSED_WON', 'CLOSED_LOST', 'CANCELLED', 'CLOSED'].includes(room.status)
  const won = room.stage === 'CLOSED_WON' || room.status === 'CLOSED_WON'

  const steps: Array<Omit<ChecklistStep, 'state'> & { done: boolean; blocked?: boolean }> = [
    {
      key: 'viewing', label: 'Vizionare', done: Boolean(completedVisit),
      detail: completedVisit ? 'Vizita a avut loc.' : visits.length ? 'Vizita este programată sau în curs de confirmare.' : 'Nu există încă o vizionare asociată dosarului.',
    },
    {
      key: 'feedback', label: 'Decizia după vizionare', done: Boolean(feedbackVisit),
      detail: feedbackVisit
        ? feedbackVisit.would_proceed === false ? 'Clientul a spus că nu continuă.' : 'Rezultatul vizitei este înregistrat.'
        : 'După vizită, clientul spune dacă proprietatea i se potrivește.',
    },
    {
      key: 'offer', label: 'Ofertă și negociere', done: accepted,
      detail: accepted ? 'O ofertă a fost acceptată în dosar; contractul se încheie separat.' : offers.length ? `${offers.length} ${offers.length === 1 ? 'ofertă înregistrată' : 'oferte înregistrate'}, niciuna acceptată încă.` : 'Nicio ofertă înregistrată încă.',
    },
    {
      key: 'documents', label: 'Documente', done: summary.total > 0 && summary.complete === summary.total,
      blocked: summary.blocked > 0,
      detail: summary.total === 0 ? 'Agentul stabilește lista de documente necesare.'
        : `${summary.complete} din ${summary.total} documente finalizate${summary.blocked ? `, ${summary.blocked} blocate` : ''}.`,
    },
    {
      key: 'signatures', label: 'Semnături', done: summary.total > 0 && summary.signatures === 0 && summary.complete === summary.total,
      detail: summary.signatures > 0 ? `${summary.signatures} ${summary.signatures === 1 ? 'document așteaptă' : 'documente așteaptă'} semnături în platformă.`
        : 'Semnarea se face în platformă; nu este o semnătură electronică calificată.',
    },
    {
      key: 'closing', label: 'Încheiere', done: won,
      detail: won ? 'Tranzacția este finalizată.' : closed ? 'Dosarul a fost închis fără finalizare.' : 'Agentul confirmă încheierea după ofertă, documente și semnături.',
    },
  ]

  let currentAssigned = false
  return steps.map(step => {
    let state: ChecklistState
    if (step.done) state = 'done'
    else if (closed) state = 'skipped'
    else if (step.blocked) state = 'blocked'
    else if (!currentAssigned) { state = 'current'; currentAssigned = true }
    else state = 'upcoming'
    const { done: _done, blocked: _blocked, ...rest } = step
    return { ...rest, state }
  })
}

export interface DocumentReadiness {
  total: number
  complete: number
  received: number
  missing: number
  blocked: number
  awaitingSignature: number
  /** 0–100, complete share; null when no checklist exists yet. */
  percent: number | null
}

export function documentReadiness(room: DealRoom): DocumentReadiness {
  const summary = summarizeDealRequirements(room.deal_document_requirements || [])
  return {
    total: summary.total, complete: summary.complete, received: summary.received,
    missing: summary.missing, blocked: summary.blocked, awaitingSignature: summary.signatures,
    percent: summary.total ? summary.completeProgress : null,
  }
}

export function requirementHelper(room: DealRoom, requirementId: string): string {
  const requirement = (room.deal_document_requirements || []).find(item => item.id === requirementId)
  return requirement ? getDealRequirementState(requirement).helper : ''
}
