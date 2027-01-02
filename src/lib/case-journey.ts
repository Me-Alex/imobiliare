export type CaseJourneyStageId = 'viewing' | 'offer' | 'documents' | 'signature'
export type CaseJourneyStageState = 'complete' | 'current' | 'upcoming' | 'closed'

export interface CaseJourneyStage {
  id: CaseJourneyStageId
  stepNumber: 1 | 2 | 3 | 4
  title: string
  shortTitle: string
  subtitle: string
  state: CaseJourneyStageState
  badge?: string
}

export interface CaseJourneyInput {
  activeWorkspace: CaseJourneyStageId
  viewingStatus?: string | null
  dealStage?: string | null
  hasActiveOffer?: boolean
  hasAcceptedOffer?: boolean
  documentsCount?: number
  requestsCount?: number
  pendingSignaturesCount?: number
  signedDocumentsCount?: number
}

export interface CaseJourneySnapshot {
  stages: readonly [CaseJourneyStage, CaseJourneyStage, CaseJourneyStage, CaseJourneyStage]
  recommendedStageId: CaseJourneyStageId
  summaryHeadline: string
  summaryDetail: string
  isClosed: boolean
}

const CANCELLED_VIEWING_STATUSES = new Set([
  'cancelled',
  'cancelled_by_client',
  'cancelled_by_agent',
  'no_show',
  'CANCELLED',
  'CANCELLED_BY_CLIENT',
  'CANCELLED_BY_AGENT',
  'NO_SHOW',
])

const COMPLETED_VIEWING_STATUSES = new Set(['completed', 'COMPLETED', 'DONE'])

export function computeCaseJourney(input: CaseJourneyInput): CaseJourneySnapshot {
  const rawViewing = input.viewingStatus ?? ''
  const rawDealStage = (input.dealStage ?? '').toUpperCase()
  const docsCount = input.documentsCount ?? 0
  const reqsCount = input.requestsCount ?? 0
  const pendingSigs = input.pendingSignaturesCount ?? 0
  const signedDocs = input.signedDocumentsCount ?? 0

  const viewingCancelled = Boolean(rawViewing && CANCELLED_VIEWING_STATUSES.has(rawViewing))
  const dealClosedLost = rawDealStage === 'CLOSED_LOST'
  const dealClosedWon = rawDealStage === 'CLOSED_WON'
  const isClosed = viewingCancelled || dealClosedLost || dealClosedWon

  const viewingComplete =
    COMPLETED_VIEWING_STATUSES.has(rawViewing) ||
    ['OFFER', 'CONTRACT', 'CLOSED_WON'].includes(rawDealStage)

  const offerComplete =
    Boolean(input.hasAcceptedOffer) ||
    ['CONTRACT', 'CLOSED_WON'].includes(rawDealStage)

  const documentsPrepared =
    docsCount > 0 || signedDocs > 0 || dealClosedWon

  const signatureComplete =
    (signedDocs > 0 && pendingSigs === 0 && (offerComplete || viewingComplete)) ||
    dealClosedWon

  let recommendedStageId: CaseJourneyStageId = 'viewing'
  if (isClosed) {
    recommendedStageId = docsCount > 0 ? 'documents' : 'viewing'
  } else if (pendingSigs > 0) {
    recommendedStageId = 'signature'
  } else if (!viewingComplete) {
    recommendedStageId = 'viewing'
  } else if (!offerComplete && (Boolean(input.hasActiveOffer) || rawDealStage === 'OFFER' || input.activeWorkspace === 'offer')) {
    recommendedStageId = 'offer'
  } else if (!documentsPrepared) {
    recommendedStageId = 'documents'
  } else if (!signatureComplete) {
    recommendedStageId = pendingSigs > 0 ? 'signature' : 'documents'
  } else if (!offerComplete) {
    recommendedStageId = 'offer'
  } else {
    recommendedStageId = 'signature'
  }

  const stageState = (
    id: CaseJourneyStageId,
    completed: boolean,
  ): CaseJourneyStageState => {
    if (completed) return 'complete'
    if (viewingCancelled || dealClosedLost) return 'closed'
    if (id === recommendedStageId || id === input.activeWorkspace) return 'current'
    return 'upcoming'
  }

  const viewingBadge = viewingComplete
    ? 'Vizită încheiată'
    : viewingCancelled
      ? 'Închisă'
      : rawViewing.toLowerCase() === 'checked_in'
        ? 'În desfășurare'
        : rawViewing.toLowerCase() === 'confirmed'
          ? 'Confirmată'
          : rawViewing
            ? 'Programată'
            : undefined

  const offerBadge = offerComplete
    ? 'Acceptată'
    : input.hasActiveOffer
      ? 'În negociere'
      : rawDealStage === 'OFFER'
        ? 'Activă'
        : undefined

  const docsBadge =
    docsCount > 0
      ? `${docsCount} ${docsCount === 1 ? 'document' : 'documente'}`
      : reqsCount > 0
        ? `${reqsCount} ${reqsCount === 1 ? 'solicitare' : 'solicitări'}`
        : undefined

  const sigBadge =
    pendingSigs > 0
      ? `${pendingSigs} de semnat`
      : signedDocs > 0
        ? `${signedDocs} ${signedDocs === 1 ? 'semnat' : 'semnate'}`
        : undefined

  const stages: [CaseJourneyStage, CaseJourneyStage, CaseJourneyStage, CaseJourneyStage] = [
    {
      id: 'viewing',
      stepNumber: 1,
      title: '1. Vizionare & Check-in',
      shortTitle: 'Vizionare',
      subtitle: 'Programare, prezență confirmată și feedback',
      state: stageState('viewing', viewingComplete),
      badge: viewingBadge,
    },
    {
      id: 'offer',
      stepNumber: 2,
      title: '2. Ofertă & Negociere',
      shortTitle: 'Ofertă',
      subtitle: 'Propunere de preț, contraofertă și acord',
      state: stageState('offer', offerComplete),
      badge: offerBadge,
    },
    {
      id: 'documents',
      stepNumber: 3,
      title: '3. Pregătire Documente',
      shortTitle: 'Documente',
      subtitle: 'Acte încărcate, date agent și generare PDF',
      state: stageState('documents', documentsPrepared && pendingSigs === 0 && signedDocs > 0),
      badge: docsBadge,
    },
    {
      id: 'signature',
      stepNumber: 4,
      title: '4. Semnare Electronică',
      shortTitle: 'Semnătură',
      subtitle: 'Verificare SHA-256 și semnătură eIDAS',
      state: stageState('signature', signatureComplete),
      badge: sigBadge,
    },
  ]

  let summaryHeadline = 'Parcurs conectat: Vizionare → Ofertă → Documente → Semnătură'
  let summaryDetail = 'Fiecare etapă preia automat datele din pasul anterior, fără să reintroduci informațiile.'

  if (viewingCancelled) {
    summaryHeadline = 'Programarea este închisă'
    summaryDetail = 'Documentele existente rămân în arhivă pentru consultare; pentru a relua procesul, programează o nouă vizionare.'
  } else if (pendingSigs > 0) {
    summaryHeadline =
      pendingSigs === 1
        ? 'Ai 1 document pregătit pentru semnare electronică'
        : `Ai ${pendingSigs} documente pregătite pentru semnare electronică`
    summaryDetail = 'Citește PDF-ul în previzualizare, verifică amprenta SHA-256 și aplică semnătura tipărită sau desenată.'
  } else if (!viewingComplete) {
    summaryHeadline = 'Etapa activă: Vizionarea proprietății'
    summaryDetail = 'După confirmarea prezenței (Check-in) și finalizarea vizitei se deblochează Fișa de vizionare și trimiterea ofertei.'
  } else if (!offerComplete && (Boolean(input.hasActiveOffer) || rawDealStage === 'OFFER')) {
    summaryHeadline = 'Etapa activă: Negocierea ofertei de preț'
    summaryDetail = 'După acceptarea ofertei, datele tranzacției trec direct în pregătirea contractului și semnare.'
  } else if (!documentsPrepared) {
    summaryHeadline = 'Etapa activă: Pregătirea actelor dosarului'
    summaryDetail = 'Completează datele pentru agent sau încarcă actele justificative pentru redactarea PDF-ului.'
  } else if (signatureComplete && offerComplete) {
    summaryHeadline = 'Dosar completat și semnat electronic'
    summaryDetail = 'Toate documentele semnate și jurnalul de audit SHA-256 sunt păstrate în arhiva dosarului.'
  }

  return {
    stages,
    recommendedStageId,
    summaryHeadline,
    summaryDetail,
    isClosed,
  }
}

export interface ViewingMilestone {
  id: 'booked' | 'confirmed' | 'checked_in' | 'completed'
  label: string
  shortLabel: string
  done: boolean
  active: boolean
}

export function computeViewingMilestones(status: string): {
  cancelled: boolean
  milestones: readonly [ViewingMilestone, ViewingMilestone, ViewingMilestone, ViewingMilestone]
} {
  const normalized = (status || '').toLowerCase()
  const cancelled = CANCELLED_VIEWING_STATUSES.has(normalized)
  const rank =
    normalized === 'completed' || normalized === 'done'
      ? 4
      : normalized === 'checked_in'
        ? 3
        : normalized === 'confirmed'
          ? 2
          : 1

  return {
    cancelled,
    milestones: [
      {
        id: 'booked',
        label: '1. Solicitată',
        shortLabel: 'Solicitată',
        done: !cancelled && rank >= 1,
        active: !cancelled && rank === 1,
      },
      {
        id: 'confirmed',
        label: '2. Confirmată',
        shortLabel: 'Confirmată',
        done: !cancelled && rank >= 2,
        active: !cancelled && rank === 2,
      },
      {
        id: 'checked_in',
        label: '3. Check-in locație',
        shortLabel: 'Check-in',
        done: !cancelled && rank >= 3,
        active: !cancelled && rank === 3,
      },
      {
        id: 'completed',
        label: '4. Vizită & Fișă',
        shortLabel: 'Finalizată',
        done: !cancelled && rank >= 4,
        active: false,
      },
    ],
  }
}
