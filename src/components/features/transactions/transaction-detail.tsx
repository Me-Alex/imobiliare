'use client'

import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { AccountProfile } from '@/contexts/auth-context'
import { formatLocalDateTimeInput, parseLocalDateTimeInput } from '@/lib/date-time-input'
import { formatTransactionMoney, getRoleLabel, getStatusLabel, getStatusTone } from '@/lib/presentation'
import { getTransactionProcess } from '@/lib/transaction-process'
import { emitFunnelEvent } from '@/lib/funnel-client'
import {
  DEAL_STAGES, addDealDocumentRequirements, canSubmitDealOffer, getActiveDealOffer, getAllowedDealOfferActions, getDealActor,
  getDealRequirementState, getDealStageGate, relationOne, requestDealOfferNotifications, submitDealOffer,
  transitionDealOffer, updateDealNextStep, type DealOfferAction, type DealRoom, type DealStage,
} from '@/lib/transaction-workspace'
import {
  OFFER_ACCEPTANCE_NOTE, OFFER_EXPIRY_PRESETS, OFFER_FINANCING_LABELS, OFFER_FINANCING_TYPES,
  isOfferExpiredByClock, validateOfferTerms,
} from '@/lib/offer-workflow'
import { OfferChain } from './offer-chain'
import {
  canAddTemplateRequirements, planTemplateAdditions, suggestedTemplateKind,
  type DocumentTemplateKind,
} from '@/lib/document-templates'
import { DocumentTemplateChecklist, DocumentTemplatePrint } from './document-template-checklist'
import { formatTransactionDate, getTransactionClient } from './transaction-list'
import {
  STAGE_LABELS, TIMELINE_KIND_LABELS, buildCaseChecklist, buildCaseTimeline,
  caseLastActivity, documentReadiness, type TimelineEntry,
} from '@/lib/case-file'
import type { DealMessageSummary } from '@/lib/deal-messages'
import { DealMessages } from './deal-messages'
import { DealMilestonesPanel } from './deal-milestones-panel'
import { offerConversion } from '@/lib/offer-conversion'
import {
  canRespondToRequirement, canReviewRequirement, createDocumentRequest,
  respondToDocumentRequest, reviewDocumentRequest,
  DOCUMENT_REQUEST_HONESTY, REQUIREMENT_STATUS_LABELS,
  type DocumentRespondAction, type DocumentReviewAction,
} from '@/lib/document-requests'
import type { DealRequirement } from '@/lib/transaction-workspace'
const CONTROL = 'min-h-11 h-auto whitespace-normal'
const SUMMARY = 'min-h-11 cursor-pointer py-3 font-medium'

interface NextStepValues {
  stage: DealStage
  nextStep: string
  owner: string
  due: string
}

export interface TransactionDraft {
  offerAmount?: string
  offerNotes?: string
  /** Phase 25 structured terms (local datetime input for expiry). */
  offerExpiresAt?: string
  offerDeposit?: string
  offerFinancing?: string
  offerClosingDate?: string
  offerConditions?: string
  decisionNote?: string
  next?: { values: NextStepValues; base: NextStepValues; committed?: boolean }
}

export type TransactionMutationKind = 'offer' | 'decision' | 'next' | 'documents'
export interface TransactionMutationResult { warning?: string; pendingParentOfferId?: string }
export interface TransactionActionError { kind: TransactionMutationKind; message: string }

function nextStepValues(room: DealRoom): NextStepValues {
  return {
    stage: room.stage, nextStep: room.next_step || '', owner: room.next_step_owner_id || '',
    due: formatLocalDateTimeInput(room.next_step_due_at),
  }
}

export function TransactionDetail({ room, profile, userId, userEmail, appointmentId, draft, busy, readUnavailable, actionError,
  unreadMessages = 0, onMessagesRead,
  onDraftChange, onMutation, onChooseAppointment, onOpenDocuments, onOpenViewing }: {
  room: DealRoom
  profile: AccountProfile
  userId: string
  userEmail: string
  appointmentId: string | null
  unreadMessages?: number
  onMessagesRead?: (dealId: string) => void
  draft: TransactionDraft
  busy: TransactionMutationKind | null
  readUnavailable: boolean
  actionError?: TransactionActionError
  onDraftChange: (changes: Partial<TransactionDraft>) => void
  onMutation: (kind: TransactionMutationKind, operation: () => Promise<void | TransactionMutationResult>, success: string, onCommitted: () => void) => Promise<void>
  onChooseAppointment: (appointmentId: string) => void
  onOpenDocuments: () => void
  onOpenViewing: () => void
}) {
  const [validationError, setValidationError] = useState<TransactionActionError | null>(null)
  const [templateKind, setTemplateKind] = useState<DocumentTemplateKind | null>(
    () => suggestedTemplateKind(relationOne(room.properties)?.transaction_type),
  )
  const [messagesOpen, setMessagesOpen] = useState(false)
  // Visible 72h default validity, fixed at mount so re-renders never
  // move the deadline the user is looking at.
  const [defaultExpiry] = useState(() =>
    formatLocalDateTimeInput(new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString()))
  const [messageSummary, setMessageSummary] = useState<DealMessageSummary | null>(null)
  const [docRequestLabel, setDocRequestLabel] = useState('')
  const [docRequestInstructions, setDocRequestInstructions] = useState('')
  const [docRequestRole, setDocRequestRole] = useState<'CLIENT' | 'OWNER'>('CLIENT')
  const [docRequestDue, setDocRequestDue] = useState('')
  const [responseNotes, setResponseNotes] = useState<Record<string, string>>({})
  const [responseFiles, setResponseFiles] = useState<Record<string, File | null>>({})
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const errorFor = (kind: TransactionMutationKind) => validationError?.kind === kind ? validationError.message : actionError?.kind === kind ? actionError.message : ''
  const offerError = errorFor('offer')
  const decisionError = errorFor('decision')
  const nextError = errorFor('next')
  const documentsError = errorFor('documents')
  const property = relationOne(room.properties)
  const process = getTransactionProcess(room, profile.role, userId)
  const participants = room.deal_participants || []
  const appointments = [...(room.deal_appointments || [])].sort((a, b) => {
    const left = relationOne(a.appointments)
    const right = relationOne(b.appointments)
    return Date.parse(right?.start_at || right?.requested_at || '') - Date.parse(left?.start_at || left?.requested_at || '')
  })
  const requirements = room.deal_document_requirements || []
  const offers = [...(room.property_offers || [])].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  const baseTimeline = buildCaseTimeline(room)
  // One summary entry for the message thread — count and last sender,
  // never a body (bodies are participant content, read in Mesaje).
  const timeline: TimelineEntry[] = messageSummary && messageSummary.count > 0 && messageSummary.lastAt
    ? [...baseTimeline, {
        id: `messages-${room.id}`, kind: 'eveniment' as const, at: messageSummary.lastAt,
        title: messageSummary.count === 1
          ? `Un mesaj în dosar${messageSummary.lastSenderLabel ? ` · ultimul de la ${messageSummary.lastSenderLabel}` : ''}`
          : `${messageSummary.count} mesaje în dosar${messageSummary.lastSenderLabel ? ` · ultimul de la ${messageSummary.lastSenderLabel}` : ''}`,
      }].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    : baseTimeline
  const checklist = buildCaseChecklist(room)
  const readiness = documentReadiness(room)
  const lastActivity = caseLastActivity(room, [messageSummary?.lastAt])
  const unread = messageSummary ? messageSummary.unread : unreadMessages
  const activeOffer = getActiveDealOffer(offers)
  const actor = getDealActor(room, profile.role, userId, activeOffer?.user_id)
  const decisionActions = process.phase === 'negotiation'
    ? getAllowedDealOfferActions(activeOffer, profile.role, userId, room).filter(action => action !== 'COUNTERED') : []
  const canSendOffer = process.phase === 'negotiation' && canSubmitDealOffer(actor, activeOffer)
  const canManage = profile.role === 'ADMIN' || room.agent_id === userId
  const offerKind = actor === 'CLIENT' ? 'OFFER' : 'COUNTER_OFFER'
  const offerButtonLabel = activeOffer ? offerKind === 'COUNTER_OFFER' ? 'Trimite contraoferta' : 'Trimite oferta revizuită' : 'Trimite oferta'
  const disabled = Boolean(busy) || readUnavailable
  const current = nextStepValues(room)
  // Rebase untouched fields on the newest read while retaining edits in this dossier.
  const next: NextStepValues = {
    stage: draft.next && draft.next.values.stage !== draft.next.base.stage ? draft.next.values.stage : current.stage,
    nextStep: draft.next && draft.next.values.nextStep !== draft.next.base.nextStep ? draft.next.values.nextStep : current.nextStep,
    owner: draft.next && draft.next.values.owner !== draft.next.base.owner ? draft.next.values.owner : current.owner,
    due: draft.next && draft.next.values.due !== draft.next.base.due ? draft.next.values.due : current.due,
  }
  const nextDirty = !draft.next?.committed && (Object.keys(current) as Array<keyof NextStepValues>).some(key => current[key] !== next[key])
  const stageGate = getDealStageGate(next.stage, offers, requirements)
  const changeNext = (changes: Partial<NextStepValues>) => onDraftChange({ next: { values: { ...next, ...changes }, base: current } })
  const selectedVisit = relationOne(appointments.find(link => link.appointment_id === appointmentId)?.appointments)

  const offerExpiresAt = draft.offerExpiresAt || defaultExpiry

  const handleOffer = async () => {
    if (disabled || !canSendOffer) return
    const amount = Number(draft.offerAmount)
    if (!Number.isFinite(amount) || amount <= 0) { setValidationError({ kind: 'offer', message: 'Introdu o sumă mai mare decât zero.' }); return }
    let expiresAt: string | null
    try {
      expiresAt = parseLocalDateTimeInput(offerExpiresAt)
    } catch (cause) {
      setValidationError({ kind: 'offer', message: cause instanceof Error ? cause.message : 'Verifică data de valabilitate.' })
      return
    }
    const validation = validateOfferTerms({
      expiresAt,
      depositAmount: draft.offerDeposit || null,
      financingType: draft.offerFinancing || null,
      closingTargetDate: draft.offerClosingDate || null,
      conditions: draft.offerConditions || null,
    }, amount)
    if (!validation.ok) { setValidationError({ kind: 'offer', message: validation.error }); return }
    setValidationError(null)
    await onMutation('offer', async () => {
      const result = await submitDealOffer({
        room, userId, userName: profile.fullName, userEmail, amount, kind: offerKind,
        parentOfferId: activeOffer?.id, actor, notes: draft.offerNotes, terms: validation.terms,
      })
      emitFunnelEvent('offer_submitted')
      void requestDealOfferNotifications({ dealId: room.id })
      if (result.parentTransitionPending) return {
        warning: 'Oferta nouă este salvată, dar starea ofertei anterioare nu a putut fi actualizată. Verifică ofertele înainte de a continua.',
        pendingParentOfferId: activeOffer?.id,
      }
      if (!result.termsRecorded) return {
        warning: 'Oferta este salvată cu suma și valabilitatea, dar termenii structurați (avans, finanțare, condiții) sunt înregistrați doar ca text în notă până la aplicarea migrării bazei de date.',
      }
    }, offerKind === 'COUNTER_OFFER' ? 'Contraoferta a fost înregistrată.' : 'Oferta a fost înregistrată.',
    () => onDraftChange({
      offerAmount: '', offerNotes: '', offerExpiresAt: '', offerDeposit: '',
      offerFinancing: '', offerClosingDate: '', offerConditions: '',
    }))
  }

  const handleDecision = async (status: Exclude<DealOfferAction, 'COUNTERED'>) => {
    if (disabled || !activeOffer || !decisionActions.includes(status)) return
    setValidationError(null)
    const labels: Record<DealOfferAction, string> = {
      ACCEPTED: 'Oferta a fost acceptată în dosar.', REJECTED: 'Oferta a fost respinsă.',
      WITHDRAWN: 'Oferta a fost retrasă.', COUNTERED: 'Contraoferta a fost înregistrată.',
      EXPIRED: 'Expirarea ofertei a fost înregistrată.',
    }
    await onMutation('decision', async () => {
      await transitionDealOffer({ offerId: activeOffer.id, nextStatus: status, actor, note: draft.decisionNote })
      void requestDealOfferNotifications({ dealId: room.id, offerId: activeOffer.id })
    }, labels[status], () => onDraftChange({ decisionNote: '' }))
  }

  const handleNextStep = async () => {
    if (disabled || !canManage || !stageGate.ok || !nextDirty) return
    setValidationError(null)
    let dueAt: string | null
    try {
      dueAt = next.due === current.due ? room.next_step_due_at || null : parseLocalDateTimeInput(next.due)
    } catch (cause) {
      setValidationError({ kind: 'next', message: cause instanceof Error ? cause.message : 'Verifică data și ora termenului.' })
      return
    }
    await onMutation('next', () => updateDealNextStep({ dealId: room.id, stage: next.stage, nextStep: next.nextStep, ownerId: next.owner || null, dueAt }),
      'Următorul pas a fost actualizat.', () => onDraftChange({ next: { values: next, base: current, committed: true } }))
  }

  const canAddTemplate = canAddTemplateRequirements({ role: profile.role, userId, room })
    && process.phase !== 'closed'
  const handleAddTemplate = async (kind: DocumentTemplateKind, selectedTypes: string[]) => {
    if (disabled || !canAddTemplate) return
    const rows = planTemplateAdditions({ kind, selectedTypes, requirements, room, requestedBy: userId })
    if (!rows.length) return
    setValidationError(null)
    await onMutation('documents', async () => {
      const added = await addDealDocumentRequirements(rows)
      if (added !== rows.length) return {
        warning: `S-au adăugat ${added} din ${rows.length} elemente. Verifică lista de documente înainte de a continua.`,
      }
    }, rows.length === 1 ? 'Elementul a fost adăugat în dosar.' : `${rows.length} elemente au fost adăugate în dosar.`, () => {})
  }

  const handleCreateDocumentRequest = async () => {
    if (disabled || !canManage) return
    setValidationError(null)
    await onMutation('documents', async () => {
      await createDocumentRequest({
        room, requestedBy: userId,
        request: {
          label: docRequestLabel, instructions: docRequestInstructions,
          responsibleRole: docRequestRole,
          dueAt: docRequestDue ? new Date(`${docRequestDue}T23:59:59`).toISOString() : null,
        },
      })
    }, 'Cererea de document a fost adăugată în dosar.', () => {
      setDocRequestLabel(''); setDocRequestInstructions(''); setDocRequestDue('')
    })
  }
  const handleRespondDocument = async (requirement: DealRequirement, action: DocumentRespondAction) => {
    if (disabled) return
    setValidationError(null)
    const labels: Record<DocumentRespondAction, string> = {
      UPLOADED: 'Documentul a fost încărcat și așteaptă verificarea agenției.',
      DECLINED: 'Răspunsul a fost înregistrat în dosar.',
      NOTE: 'Răspunsul a fost înregistrat în dosar.',
    }
    await onMutation('documents', async () => {
      await respondToDocumentRequest({
        requirement, room, userId, action,
        note: responseNotes[requirement.id] || '',
        file: responseFiles[requirement.id] || null,
      })
    }, labels[action], () => {
      setResponseNotes(current => ({ ...current, [requirement.id]: '' }))
      setResponseFiles(current => ({ ...current, [requirement.id]: null }))
    })
  }
  const handleReviewDocument = async (requirement: DealRequirement, action: DocumentReviewAction) => {
    if (disabled) return
    setValidationError(null)
    const labels: Record<DocumentReviewAction, string> = {
      APPROVED: 'Documentul a fost aprobat în dosar.',
      REJECTED: 'Documentul a fost respins, cu explicația înregistrată.',
      NEEDS_INFO: 'Completările au fost solicitate în dosar.',
      WAIVED: 'Agenția a renunțat la acest document.',
    }
    await onMutation('documents', async () => {
      await reviewDocumentRequest({
        requirementId: requirement.id, action,
        note: reviewNotes[requirement.id] || '',
      })
    }, labels[action], () => {
      setReviewNotes(current => ({ ...current, [requirement.id]: '' }))
    })
  }

  const offerCurrency = activeOffer?.currency || property?.currency || 'EUR'
  const offerForm = canSendOffer ? <form aria-label="Propune o ofertă" aria-describedby={offerError ? 'transaction-offer-error' : undefined} noValidate className="mt-4 space-y-4" onSubmit={event => { event.preventDefault(); void handleOffer() }}>
    <div><Label htmlFor="deal-offer">{offerKind === 'COUNTER_OFFER' ? 'Propune altă sumă' : 'Suma oferită'} ({offerCurrency})</Label>
      <Input id="deal-offer" className="mt-1 min-h-11" type="number" min="0" step="any" required aria-invalid={validationError?.kind === 'offer'} aria-describedby={validationError?.kind === 'offer' ? 'transaction-offer-error' : undefined} value={draft.offerAmount || ''} onChange={event => onDraftChange({ offerAmount: event.target.value })} placeholder="Ex. 145000" disabled={Boolean(busy)} /></div>
    <div>
      <Label htmlFor="offer-expires">Valabilă până la (ora locală)</Label>
      <Input id="offer-expires" className="mt-1 min-h-11 min-w-0 max-w-full" type="datetime-local" required value={offerExpiresAt} onChange={event => onDraftChange({ offerExpiresAt: event.target.value })} disabled={Boolean(busy)} />
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Termene rapide de valabilitate">
        {OFFER_EXPIRY_PRESETS.map(preset => (
          <Button key={preset.hours} type="button" variant="outline" className={CONTROL} disabled={Boolean(busy)}
            onClick={() => onDraftChange({ offerExpiresAt: formatLocalDateTimeInput(new Date(Date.now() + preset.hours * 60 * 60 * 1000).toISOString()) })}>
            {preset.label}
          </Button>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">După acest moment oferta nu mai poate fi acceptată. Expirarea se înregistrează în dosar de către un participant; nu există un proces automat care să o marcheze.</p>
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div><Label htmlFor="offer-deposit">Avans propus ({offerCurrency}, opțional)</Label>
        <Input id="offer-deposit" className="mt-1 min-h-11" type="number" min="0" step="any" value={draft.offerDeposit || ''} onChange={event => onDraftChange({ offerDeposit: event.target.value })} placeholder="Ex. 10000" disabled={Boolean(busy)} /></div>
      <div><Label htmlFor="offer-financing">Finanțare (opțional)</Label>
        <select id="offer-financing" className="mt-1 min-h-11 w-full rounded-md border bg-background px-3 text-sm" value={draft.offerFinancing || ''} onChange={event => onDraftChange({ offerFinancing: event.target.value })} disabled={Boolean(busy)}>
          <option value="">Nespecificată</option>
          {OFFER_FINANCING_TYPES.map(type => <option key={type} value={type}>{OFFER_FINANCING_LABELS[type]}</option>)}
        </select></div>
      <div><Label htmlFor="offer-closing">Finalizare propusă (opțional)</Label>
        <Input id="offer-closing" className="mt-1 min-h-11 min-w-0 max-w-full" type="date" value={draft.offerClosingDate || ''} onChange={event => onDraftChange({ offerClosingDate: event.target.value })} disabled={Boolean(busy)} /></div>
    </div>
    <div><Label htmlFor="offer-conditions">Condiții (opțional)</Label><Textarea id="offer-conditions" className="mt-1" value={draft.offerConditions || ''} onChange={event => onDraftChange({ offerConditions: event.target.value })} placeholder="Ex. sub rezerva aprobării creditului, predare liberă la semnare" rows={3} maxLength={1000} disabled={Boolean(busy)} /></div>
    <div><Label htmlFor="offer-notes">Mesaj pentru cealaltă parte (opțional)</Label><Textarea id="offer-notes" className="mt-1" value={draft.offerNotes || ''} onChange={event => onDraftChange({ offerNotes: event.target.value })} placeholder="Orice altceva trebuie să știe cealaltă parte" rows={2} disabled={Boolean(busy)} /></div>
    {offerError && <FormError id="transaction-offer-error" message={offerError} />}
    <Button type="submit" className={CONTROL} disabled={disabled} aria-busy={busy === 'offer'} aria-describedby={offerError ? 'transaction-offer-error' : undefined}>{busy === 'offer' ? 'Se trimite…' : offerButtonLabel}</Button>
  </form> : null

  const activeExpired = Boolean(activeOffer && isOfferExpiredByClock(activeOffer))
  const conversion = offerConversion(room)
  const offerSection = <section id="dosar-oferta" aria-label="Oferta tranzacției" className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
    {conversion && <div className="rounded-lg border p-4">
      <h2 className="font-semibold">Acord înregistrat în dosar</h2>
      <p className="mt-1 text-sm">{conversion.summary}</p>
      <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
        <li>Preț convenit: {conversion.price !== null ? formatTransactionMoney(conversion.price, conversion.currency) : 'neînregistrat'}</li>
        <li>Avans convenit: {conversion.depositAmount !== null ? formatTransactionMoney(conversion.depositAmount, conversion.currency) : 'nespecificat'}</li>
        <li>Finanțare: {conversion.financingLabel ?? 'nespecificată'}</li>
        <li>Termen propus pentru finalizare: {conversion.closingTargetDate ? formatTransactionDate(conversion.closingTargetDate) : 'nespecificat'}</li>
        {conversion.conditions && <li>Condiții: {conversion.conditions}</li>}
        <li>Părți în dosar: {conversion.parties.length ? conversion.parties.join(', ') : 'niciuna confirmată'}{conversion.missingParties.length ? ` · lipsește: ${conversion.missingParties.join(', ')}` : ''}</li>
        {conversion.recordedAt && <li>Înregistrat la {formatTransactionDate(conversion.recordedAt)}</li>}
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">{OFFER_ACCEPTANCE_NOTE}</p>
    </div>}
    {activeOffer ? <div>
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-xl font-semibold">{formatTransactionMoney(activeOffer.offer_price, activeOffer.currency)}</h2><StatusBadge status={activeExpired ? 'EXPIRED' : activeOffer.status} /></div>
      <p className="mt-1 text-sm text-muted-foreground">{activeOffer.offer_kind === 'COUNTER_OFFER' ? 'Contraoferta curentă' : 'Oferta curentă'}</p>
      {activeExpired && <p role="status" className="mt-3 rounded-lg border border-amber-300 p-3 text-sm">Termenul de valabilitate a trecut{activeOffer.expires_at ? <> la {formatTransactionDate(activeOffer.expires_at)}</> : null}, deci oferta nu mai poate fi acceptată, respinsă sau contraofertată. Marcheaz-o expirată sau trimite o ofertă nouă.</p>}
      {activeOffer.notes && <p className="mt-3 whitespace-pre-wrap text-sm">{activeOffer.notes}</p>}
      {decisionActions.length > 0 && <div role="group" aria-label="Răspunde la ofertă" aria-describedby={decisionError ? 'transaction-decision-error' : undefined} className="mt-4">
        <details><summary className={`${SUMMARY} text-sm text-muted-foreground`}>Adaugă o notă la răspuns</summary><Textarea className="mt-2" value={draft.decisionNote || ''} onChange={event => onDraftChange({ decisionNote: event.target.value })} aria-label="Notă pentru răspuns (opțional)" rows={2} disabled={Boolean(busy)} /></details>
        {decisionError && <FormError id="transaction-decision-error" message={decisionError} />}
        {decisionActions.includes('ACCEPTED') && <p className="mt-3 text-sm text-muted-foreground">{OFFER_ACCEPTANCE_NOTE}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {decisionActions.includes('ACCEPTED') && <Button className={CONTROL} disabled={disabled} aria-describedby={decisionError ? 'transaction-decision-error' : undefined} onClick={() => void handleDecision('ACCEPTED')}>Acceptă oferta în dosar</Button>}
          {decisionActions.includes('REJECTED') && <Button className={CONTROL} variant="outline" disabled={disabled} aria-describedby={decisionError ? 'transaction-decision-error' : undefined} onClick={() => void handleDecision('REJECTED')}>Respinge</Button>}
          {decisionActions.includes('WITHDRAWN') && <Button className={CONTROL} variant="outline" disabled={disabled} aria-describedby={decisionError ? 'transaction-decision-error' : undefined} onClick={() => void handleDecision('WITHDRAWN')}>Retrage oferta</Button>}
          {decisionActions.includes('EXPIRED') && <Button className={CONTROL} variant="outline" disabled={disabled} aria-describedby={decisionError ? 'transaction-decision-error' : undefined} onClick={() => void handleDecision('EXPIRED')}>Marchează expirată</Button>}
        </div>
        {busy === 'decision' && <p role="status" className="mt-2 text-sm">Se înregistrează răspunsul…</p>}
      </div>}
    </div> : offers.length === 0 ? <p className="text-sm text-muted-foreground">Nu există încă o ofertă.</p> : null}
    {offerForm && (activeOffer && !activeExpired ? <details className="border-t pt-3"><summary className={SUMMARY}>Propune o altă ofertă</summary>{offerForm}</details> : offerForm)}
    {offers.length > 0 && <OfferChain offers={offers} />}
  </section>

  const documentSection = <section id="dosar-documente" aria-label="Documentele tranzacției">
    {requirements.length ? <>
      <p className="text-sm text-muted-foreground"><span className="tabular-nums">{readiness.complete} din {readiness.total}</span> documente finalizate{readiness.awaitingSignature ? <> · <span className="tabular-nums">{readiness.awaitingSignature}</span> în așteptarea semnăturii</> : null}{readiness.blocked ? <> · <span className="tabular-nums">{readiness.blocked}</span> blocate</> : null}. Semnarea se face în platformă și nu este o semnătură electronică calificată.</p>
      <p className="mt-2 text-xs text-muted-foreground">{DOCUMENT_REQUEST_HONESTY}</p>
      <div className="divide-y">{requirements.map(requirement => {
        const state = getDealRequirementState(requirement)
        const canRespond = canRespondToRequirement(requirement, room, userId)
        const canReview = canReviewRequirement(requirement, room, userId, profile.role)
        return <div key={requirement.id} className="py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 [overflow-wrap:anywhere]"><p className="text-sm font-medium">{requirement.label}</p><p className="mt-1 text-xs text-muted-foreground">{getRoleLabel(requirement.responsible_role)} · {REQUIREMENT_STATUS_LABELS[requirement.status] || state.helper}{requirement.due_at ? <> · termen <span className="tabular-nums">{formatTransactionDate(requirement.due_at)}</span></> : null}</p></div>
            <StatusBadge status={state.displayStatus} />
          </div>
          {requirement.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">Instrucțiuni: {requirement.notes}</p>}
          {requirement.response_note && <p className="mt-2 whitespace-pre-wrap text-sm">Răspuns{requirement.responded_at ? <> ({formatTransactionDate(requirement.responded_at)})</> : null}: {requirement.response_note}</p>}
          {requirement.review_note && <p className="mt-2 whitespace-pre-wrap text-sm">Verificare{requirement.reviewed_at ? <> ({formatTransactionDate(requirement.reviewed_at)})</> : null}: {requirement.review_note}</p>}
          {canRespond && <details className="mt-2">
            <summary className={`${SUMMARY} text-sm`}>Răspunde la această cerere</summary>
            <div className="space-y-3 py-2">
              <div><Label htmlFor={`doc-file-${requirement.id}`}>Fișier (PDF sau imagine)</Label>
                <Input id={`doc-file-${requirement.id}`} className="mt-1 min-h-11" type="file" disabled={Boolean(busy)}
                  onChange={event => setResponseFiles(current => ({ ...current, [requirement.id]: event.target.files?.[0] || null }))} /></div>
              <div><Label htmlFor={`doc-note-${requirement.id}`}>Mesaj (obligatoriu dacă nu poți furniza documentul)</Label>
                <Textarea id={`doc-note-${requirement.id}`} className="mt-1" rows={2} maxLength={2000} disabled={Boolean(busy)}
                  value={responseNotes[requirement.id] || ''}
                  onChange={event => setResponseNotes(current => ({ ...current, [requirement.id]: event.target.value }))} /></div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className={CONTROL} disabled={disabled || !responseFiles[requirement.id]} onClick={() => void handleRespondDocument(requirement, 'UPLOADED')}>Încarcă documentul</Button>
                <Button type="button" variant="outline" className={CONTROL} disabled={disabled} onClick={() => void handleRespondDocument(requirement, 'NOTE')}>Trimite doar mesajul</Button>
                <Button type="button" variant="outline" className={CONTROL} disabled={disabled} onClick={() => void handleRespondDocument(requirement, 'DECLINED')}>Nu pot furniza acest document</Button>
              </div>
            </div>
          </details>}
          {canReview && <details className="mt-2">
            <summary className={`${SUMMARY} text-sm`}>Verifică răspunsul</summary>
            <div className="space-y-3 py-2">
              <div><Label htmlFor={`doc-review-${requirement.id}`}>Nota verificării (obligatorie la respingere/completări)</Label>
                <Textarea id={`doc-review-${requirement.id}`} className="mt-1" rows={2} maxLength={2000} disabled={Boolean(busy)}
                  value={reviewNotes[requirement.id] || ''}
                  onChange={event => setReviewNotes(current => ({ ...current, [requirement.id]: event.target.value }))} /></div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className={CONTROL} disabled={disabled || !requirement.document_id} onClick={() => void handleReviewDocument(requirement, 'APPROVED')}>Aprobă</Button>
                <Button type="button" variant="outline" className={CONTROL} disabled={disabled} onClick={() => void handleReviewDocument(requirement, 'NEEDS_INFO')}>Cere completări</Button>
                <Button type="button" variant="outline" className={CONTROL} disabled={disabled} onClick={() => void handleReviewDocument(requirement, 'REJECTED')}>Respinge</Button>
                <Button type="button" variant="ghost" className={CONTROL} disabled={disabled} onClick={() => void handleReviewDocument(requirement, 'WAIVED')}>Renunță la document</Button>
              </div>
              {!requirement.document_id && <p className="text-xs text-muted-foreground">Aprobarea cere un document asociat; fără document poți cere completări sau renunța la cerere.</p>}
            </div>
          </details>}
        </div>
      })}</div>
    </> : <p className="text-sm text-muted-foreground">Agentul stabilește documentele necesare. Lista apare aici când este creată.</p>}
    {documentsError && <FormError id="transaction-documents-error" message={documentsError} />}
    {canManage && process.phase !== 'closed' && <details className="mt-4 border-t pt-2">
      <summary className={`${SUMMARY} text-sm`}>Cere un document specific</summary>
      <div className="space-y-3 py-2">
        <div><Label htmlFor="doc-request-label">Documentul cerut</Label>
          <Input id="doc-request-label" className="mt-1 min-h-11" maxLength={180} disabled={Boolean(busy)} value={docRequestLabel}
            onChange={event => setDocRequestLabel(event.target.value)} placeholder="Ex. Adeverință de venit pe ultimele 3 luni" /></div>
        <div><Label htmlFor="doc-request-instructions">Instrucțiuni pentru client (opțional)</Label>
          <Textarea id="doc-request-instructions" className="mt-1" rows={2} maxLength={2000} disabled={Boolean(busy)} value={docRequestInstructions}
            onChange={event => setDocRequestInstructions(event.target.value)} placeholder="Ce trebuie să conțină, de unde se obține, în ce format" /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="doc-request-role">Cui i se cere</Label>
            <select id="doc-request-role" className="mt-1 min-h-11 w-full rounded-md border bg-background px-3 text-sm" disabled={Boolean(busy)} value={docRequestRole}
              onChange={event => setDocRequestRole(event.target.value as 'CLIENT' | 'OWNER')}>
              <option value="CLIENT">Client</option><option value="OWNER">Proprietar</option>
            </select></div>
          <div><Label htmlFor="doc-request-due">Termen (opțional)</Label>
            <Input id="doc-request-due" className="mt-1 min-h-11" type="date" disabled={Boolean(busy)} value={docRequestDue}
              onChange={event => setDocRequestDue(event.target.value)} /></div>
        </div>
        <Button type="button" className={CONTROL} disabled={disabled || docRequestLabel.trim().length < 3} onClick={() => void handleCreateDocumentRequest()}>Adaugă cererea în dosar</Button>
      </div>
    </details>}
    <Button variant={process.phase === 'contract' ? 'default' : 'outline'} className={`mt-4 ${CONTROL}`} disabled={!appointmentId} onClick={onOpenDocuments}>{process.phase === 'contract' && process.target === 'documents' ? process.actionLabel : 'Consultă documentele'}</Button>
    {!appointmentId && <p className="mt-2 text-sm text-muted-foreground">{appointments.length ? 'Alege vizionarea de mai sus pentru a deschide documentele potrivite.' : 'Documentele se deschid după asocierea unei vizionări cu acest dosar.'}</p>}
    <DocumentTemplateChecklist
      room={room}
      kind={templateKind}
      onKindChange={setTemplateKind}
      canAdd={canAddTemplate}
      busy={busy === 'documents'}
      disabled={disabled}
      error={documentsError}
      onAdd={(kind, selectedTypes) => void handleAddTemplate(kind, selectedTypes)}
    />
  </section>

  return <div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
    <header>
      <h1 id="transaction-detail-title" tabIndex={-1} className="scroll-mt-36 text-2xl font-semibold leading-snug">{property?.title || room.title}</h1>
      {property?.address && <p className="mt-2 text-sm text-muted-foreground">{property.address}</p>}
      <p className="mt-2 text-sm"><span className="text-muted-foreground">Client: </span>{getTransactionClient(room)}</p>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span>Etapă: <span className="font-medium text-foreground">{STAGE_LABELS[room.stage]}</span></span>
        {lastActivity && <span>Ultima activitate: <span className="tabular-nums">{formatTransactionDate(lastActivity)}</span></span>}
        {room.next_step_due_at && process.phase !== 'closed' && <span>Termen pas următor: <span className="tabular-nums">{formatTransactionDate(room.next_step_due_at)}</span></span>}
      </p>
      <nav aria-label="Secțiunile dosarului" className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-y py-3 text-sm">
        {[['#dosar-repere', 'Repere'], ['#dosar-cronologie', 'Cronologie'], ['#dosar-documente', 'Documente'], ['#dosar-vizionari', 'Vizionări'], ['#dosar-oferta', 'Ofertă'], ['#dosar-mesaje', unread > 0 ? `Mesaje · ${unread} necitite` : 'Mesaje']].map(([href, label]) =>
          <a key={href} href={href} className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline">{label}</a>)}
      </nav>
      {appointments.length > 1 ? <div className="mt-4">
        <Label htmlFor="transaction-appointment">Vizionarea din acest dosar</Label>
        <select id="transaction-appointment" className="mt-1 min-h-11 w-full min-w-0 max-w-full rounded-md border bg-background px-3 text-sm" value={appointmentId || ''} onChange={event => onChooseAppointment(event.target.value)}>
          <option value="">Alege vizionarea pentru documente</option>
          {appointments.map((link, index) => { const visit = relationOne(link.appointments); return <option key={link.appointment_id} value={link.appointment_id}>{visit ? `${formatTransactionDate(visit.start_at || visit.requested_at)} · ${getStatusLabel(visit.status)}` : `Vizionarea ${index + 1} · detalii indisponibile`}</option> })}
        </select>
        <p className="mt-2 text-sm text-muted-foreground">Documentele și rezultatul vizitei se deschid pentru vizionarea aleasă.</p>
      </div> : selectedVisit ? <p className="mt-3 text-sm text-muted-foreground">Vizionare: {formatTransactionDate(selectedVisit.start_at || selectedVisit.requested_at)} · {getStatusLabel(selectedVisit.status)}</p> : null}
    </header>
    <section aria-label="Ce urmează în acest dosar" className="border-y py-5">
      <h2 className="text-lg font-semibold">{process.title}</h2>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">{process.description}</p>
      {!process.actionable && process.phase !== 'closed' && <p className="mt-2 text-sm">Se așteaptă: {process.actor.toLocaleLowerCase('ro')}.</p>}
      <ol className="mt-5 space-y-0 divide-y border-y" aria-label="Pașii dosarului">
        {checklist.map(step => <li key={step.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
          <span className="min-w-0"><span className="text-sm font-medium">{step.label}</span>
          <span className="block text-xs text-muted-foreground">{step.detail}</span></span>
          <span className="shrink-0 text-xs font-medium text-muted-foreground">{{ done: 'Finalizat', current: 'Pasul curent', upcoming: 'Urmează', blocked: 'Blocat', skipped: 'Neparcurs' }[step.state]}</span>
        </li>)}
      </ol>
      {process.target === 'viewings' && <><Button className={`mt-4 ${CONTROL}`} disabled={!appointmentId} onClick={onOpenViewing}>{process.actionLabel}</Button>{!appointmentId && <p className="mt-2 text-sm text-muted-foreground">{appointments.length ? 'Alege vizionarea din acest dosar pentru a continua.' : 'Acest dosar nu are încă o vizionare asociată.'}</p>}</>}
    </section>
    <DealMilestonesPanel room={room} role={profile.role} userId={userId}
      dealTitle={property?.title || room.title} closed={process.phase === 'closed'} />
    {process.phase === 'negotiation' && offerSection}
    {process.phase === 'contract' && documentSection}
    <div className="divide-y border-y">
      {process.phase !== 'negotiation' && <details className="py-3"><summary className={SUMMARY}>Oferte{offers.length ? ` · ${offers.length}` : ''}</summary><div className="py-3">{offerSection}</div></details>}
      {process.phase !== 'contract' && <details className="py-3"><summary className={SUMMARY}>Documente{requirements.length ? ` · ${requirements.length}` : ''}</summary><div className="py-3">{documentSection}</div></details>}
      <details className="py-3"><summary className={SUMMARY}>Vizionări și persoanele implicate</summary><div id="dosar-vizionari" className="space-y-4 py-3">
        {appointments.length === 0 && <p className="text-sm text-muted-foreground">Nicio vizionare asociată acestui dosar încă.</p>}
        {appointments.map(link => { const visit = relationOne(link.appointments); return visit ? <div key={link.appointment_id}><p className="text-sm">{formatTransactionDate(visit.start_at || visit.requested_at)} · {getStatusLabel(visit.status)}</p><p className="mt-1 text-sm text-muted-foreground">{visit.client_name} · {visit.staff_name}</p>{(visit.feedback || visit.rating != null || visit.would_proceed != null) && <p className="mt-1 text-sm">{visit.would_proceed === true ? 'Clientul vrea să continue. ' : visit.would_proceed === false ? 'Clientul nu vrea să continue. ' : ''}{visit.rating != null ? `Notă ${visit.rating}/5. ` : ''}{visit.feedback}</p>}</div> : null })}
        {participants.map(participant => { const person = relationOne(participant.profiles); return <p key={participant.profile_id} className="text-sm"><span className="font-medium">{person?.full_name || person?.name || getRoleLabel(participant.participant_role)}</span><span className="text-muted-foreground"> · {getRoleLabel(participant.participant_role)}</span></p> })}
        <Button variant="outline" className={CONTROL} disabled={!appointmentId} onClick={onOpenViewing}>Consultă vizionarea</Button>
      </div></details>
      {canManage && process.phase !== 'closed' && <details open={process.target === 'next'} className="py-3"><summary className={SUMMARY}>Gestionarea tranzacției</summary><form aria-label="Actualizează pasul tranzacției" aria-describedby={nextError ? 'transaction-next-error' : undefined} className="space-y-4 py-3" onSubmit={event => { event.preventDefault(); void handleNextStep() }}>
        <div><Label htmlFor="deal-stage">Etapă</Label><select id="deal-stage" className="mt-1 min-h-11 w-full rounded-md border bg-background px-3 text-sm" value={next.stage} onChange={event => changeNext({ stage: event.target.value as DealStage })} disabled={Boolean(busy)}>{DEAL_STAGES.map(value => <option key={value} value={value}>{STAGE_LABELS[value]}</option>)}</select></div>
        <div><Label htmlFor="next-step">Acțiune</Label><Textarea id="next-step" className="mt-1" value={next.nextStep} onChange={event => changeNext({ nextStep: event.target.value })} rows={3} maxLength={500} disabled={Boolean(busy)} /></div>
        {!stageGate.ok && <p role="status" className="rounded-lg border border-amber-300 p-3 text-sm">{stageGate.reason}</p>}
        <div><Label htmlFor="next-owner">Responsabil</Label><select id="next-owner" className="mt-1 min-h-11 w-full rounded-md border bg-background px-3 text-sm" value={next.owner} onChange={event => changeNext({ owner: event.target.value })} disabled={Boolean(busy)}><option value="">Nealocat</option>{next.owner && !participants.some(item => item.profile_id === next.owner) && <option value={next.owner}>Responsabilul actual</option>}{participants.map(participant => { const person = relationOne(participant.profiles); return <option key={participant.profile_id} value={participant.profile_id}>{person?.full_name || person?.name || getRoleLabel(participant.participant_role)}</option> })}</select></div>
        <div><Label htmlFor="next-due">Termen (ora locală)</Label><Input id="next-due" className="mt-1 min-h-11 min-w-0 max-w-full" type="datetime-local" aria-invalid={validationError?.kind === 'next'} aria-describedby={validationError?.kind === 'next' ? 'transaction-next-error' : undefined} value={next.due} onChange={event => changeNext({ due: event.target.value })} disabled={Boolean(busy)} /></div>
        {nextDirty && <p role="status" className="text-sm text-muted-foreground">Ai modificări nesalvate în acest dosar.</p>}
        {draft.next?.committed && <p role="status" className="text-sm text-muted-foreground">Modificările au fost salvate. Verificăm starea actualizată a dosarului.</p>}
        {nextError && <FormError id="transaction-next-error" message={nextError} />}
        <Button type="submit" className={`w-full ${CONTROL}`} disabled={disabled || !stageGate.ok || !nextDirty} aria-busy={busy === 'next'} aria-describedby={nextError ? 'transaction-next-error' : undefined}>{busy === 'next' ? 'Se salvează…' : 'Salvează pasul'}</Button>
      </form></details>}
      <details id="dosar-cronologie" open className="py-3"><summary className={SUMMARY}>Cronologie{timeline.length ? ` · ${timeline.length}` : ''}</summary><div className="divide-y py-3">{timeline.length ? timeline.map(entry => <div key={entry.id} className="py-3"><p className="text-sm"><span className="font-medium">{TIMELINE_KIND_LABELS[entry.kind]}</span> · {entry.title}</p>{entry.detail && <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{entry.detail}</p>}<p className="mt-1 text-xs tabular-nums text-muted-foreground">{formatTransactionDate(entry.at)}</p></div>) : <p className="text-sm text-muted-foreground">Nu sunt evenimente înregistrate în acest dosar.</p>}</div></details>
      <details id="dosar-mesaje" className="py-3" onToggle={event => setMessagesOpen(event.currentTarget.open)}>
        <summary className={SUMMARY}>Mesaje{unread > 0 ? ` · ${unread} necitite` : messageSummary && messageSummary.count > 0 ? ` · ${messageSummary.count}` : ''}</summary>
        <DealMessages room={room} userId={userId} open={messagesOpen}
          onSummary={summary => {
            setMessageSummary(summary)
            if (summary.unread === 0) onMessagesRead?.(room.id)
          }} />
      </details>
    </div>
    <DocumentTemplatePrint room={room} kind={templateKind} title={property?.title || room.title} />
    <Button type="button" variant="link" className={`${CONTROL} px-0 print:hidden`} onClick={() => {
      window.scrollTo({ top: 0, behavior: 'instant' })
      document.querySelector<HTMLElement>('[data-transaction-workspace] h1')?.focus({ preventScroll: true })
    }}>Înapoi sus</Button>
  </div>
}

function StatusBadge({ status }: { status: string }) {
  return <Badge variant="outline" className={`max-w-full whitespace-normal text-xs ${getStatusTone(status)}`}>{getStatusLabel(status)}</Badge>
}

function FormError({ id, message }: { id: string; message: string }) {
  return <p id={id} role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{message}</p>
}
