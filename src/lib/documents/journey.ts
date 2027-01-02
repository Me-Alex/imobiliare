import type { AccountRole } from '@/lib/account-roles'
import type { InteractiveDocumentKind, SignerPartyRole } from './interactive-templates'
import type { SignedDocumentRecord, DocumentSignatureRow } from './signed-documents-store'

export interface SignedDocumentSummary extends SignedDocumentRecord {
  signatures: DocumentSignatureRow[]
}

export type JourneyStepStatus =
  | 'NOT_STARTED'
  | 'ACTION_REQUIRED'
  | 'WAITING_OTHER'
  | 'COMPLETED'

export interface DocumentStepAssessment {
  status: JourneyStepStatus
  badgeLabel: string
  whoActsLabel: string
  ctaLabel: string
  canViewerSignNow: boolean
  viewerSignRole: SignerPartyRole | null
  nextStepExplanation: string
}

export interface JourneyStepDefinition {
  id: string
  stepNumber: number
  title: string
  plainDescription: string
  documentKind?: InteractiveDocumentKind
  altDocumentKinds?: InteractiveDocumentKind[]
}

export interface ComputedJourneyStep extends JourneyStepDefinition {
  status: JourneyStepStatus
  badgeLabel: string
  whoActsLabel: string
  ctaLabel: string
  document: SignedDocumentSummary | null
  canViewerSignNow: boolean
  viewerSignRole: SignerPartyRole | null
}

export interface StaffTodoItem {
  document: SignedDocumentSummary
  priority: 'SIGN_NOW' | 'WAITING_CLIENT'
  badgeLabel: string
  summary: string
  ctaLabel: string
}

const ROLE_DISPLAY_WAITING: Record<SignerPartyRole, string> = {
  CLIENT: 'Așteaptă clientul',
  OWNER: 'Așteaptă proprietarul',
  AGENT: 'Așteaptă agentul',
}

export function getJourneyStepsForRole(role: AccountRole): JourneyStepDefinition[] {
  if (role === 'OWNER') {
    return [
      {
        id: 'owner_mandate',
        stepNumber: 1,
        title: 'Mandat de promovare',
        plainDescription: 'Stabilești condițiile prin care HQS Imobiliare promovează proprietatea ta.',
        documentKind: 'owner_mandate',
      },
      {
        id: 'reservation_offer',
        stepNumber: 2,
        title: 'Ofertă și rezervare',
        plainDescription: 'Confirmi oferta primită de la un cumpărător sau chiriaș și condițiile de rezervare.',
        documentKind: 'reservation_offer',
      },
      {
        id: 'rental_contract',
        stepNumber: 3,
        title: 'Contract',
        plainDescription: 'Semnezi electronic contractul de închiriere împreună cu chiriașul.',
        documentKind: 'rental_contract',
      },
      {
        id: 'handover_protocol',
        stepNumber: 4,
        title: 'Predare-primire',
        plainDescription: 'Consemnezi predarea cheilor, indexurile contoarelor și starea locuinței.',
        documentKind: 'handover_protocol',
      },
    ]
  }

  return [
    {
      id: 'viewing',
      stepNumber: 1,
      title: 'Vizionare programată',
      plainDescription: 'Alegi proprietatea și confirmi data și ora întâlnirii cu agentul HQS.',
    },
    {
      id: 'viewing_report',
      stepNumber: 2,
      title: 'Fișa de vizionare',
      plainDescription: 'Confirmi vizionarea proprietății. Nu implică obligație de comision prin ea însăși.',
      documentKind: 'viewing_report',
    },
    {
      id: 'reservation_offer',
      stepNumber: 3,
      title: 'Ofertă / Rezervare',
      plainDescription: 'Dacă proprietatea îți place, trimiți oferta oficială și blochezi proprietatea.',
      documentKind: 'reservation_offer',
    },
    {
      id: 'contract',
      stepNumber: 4,
      title: 'Contract',
      plainDescription: 'Semnezi contractul de intermediere sau contractul de închiriere, 100% online.',
      documentKind: 'brokerage_agreement',
      altDocumentKinds: ['rental_contract'],
    },
    {
      id: 'handover_protocol',
      stepNumber: 5,
      title: 'Predare-primire',
      plainDescription: 'La final, semnezi procesul-verbal cu cheile și indexurile de utilități.',
      documentKind: 'handover_protocol',
    },
  ]
}

export function resolveViewerPartyRole(
  doc: SignedDocumentSummary,
  viewerRole: AccountRole,
  viewerUserId: string,
  viewerEmail: string,
): SignerPartyRole | null {
  const signedRoles = new Set(doc.signatures.map((s) => s.signerRole))
  const emailLower = viewerEmail.toLowerCase()

  for (const req of doc.requiredSigners) {
    if (signedRoles.has(req.role)) continue
    if (req.role === 'AGENT' && (viewerRole === 'AGENT' || viewerRole === 'ADMIN')) return 'AGENT'
    if (req.userId && req.userId === viewerUserId) return req.role
    if (req.email && req.email.toLowerCase() === emailLower) return req.role
    if (req.role === viewerRole && (viewerRole === 'CLIENT' || viewerRole === 'OWNER')) return req.role
  }

  // Fallback for document creator on unsigned CLIENT/OWNER roles
  if (doc.createdBy === viewerUserId) {
    const fallback = doc.requiredSigners.find(
      (r) => !signedRoles.has(r.role) && (r.role === 'CLIENT' || r.role === 'OWNER'),
    )
    if (fallback) return fallback.role
  }

  return null
}

export function assessDocumentForViewer(
  doc: SignedDocumentSummary,
  viewerRole: AccountRole,
  viewerUserId: string,
  viewerEmail: string,
): DocumentStepAssessment {
  if (doc.status === 'SIGNED') {
    return {
      status: 'COMPLETED',
      badgeLabel: 'Finalizat',
      whoActsLabel: 'Semnat de toate părțile',
      ctaLabel: 'Descarcă PDF',
      canViewerSignNow: false,
      viewerSignRole: null,
      nextStepExplanation: 'Toate părțile au semnat documentul. Poți descărca oricând PDF-ul final.',
    }
  }

  const signRole = resolveViewerPartyRole(doc, viewerRole, viewerUserId, viewerEmail)
  if (doc.status === 'DRAFT') {
    if (doc.createdBy === viewerUserId || viewerRole === 'AGENT' || viewerRole === 'ADMIN') {
      return {
        status: 'ACTION_REQUIRED',
        badgeLabel: 'Ciornă în lucru',
        whoActsLabel: 'Trebuie să continui completarea',
        ctaLabel: 'Continuă completarea',
        canViewerSignNow: Boolean(signRole),
        viewerSignRole: signRole,
        nextStepExplanation: 'Completează câmpurile rămase și treci la semnare.',
      }
    }
  }

  if (signRole) {
    const isCountersign = doc.signatures.length > 0
    return {
      status: 'ACTION_REQUIRED',
      badgeLabel: 'Așteaptă semnătura ta',
      whoActsLabel: isCountersign ? 'Contrapartea a semnat — acum e rândul tău' : 'Este rândul tău să semnezi',
      ctaLabel: isCountersign ? 'Contrasemnează' : 'Completează și semnează',
      canViewerSignNow: true,
      viewerSignRole: signRole,
      nextStepExplanation: isCountersign
        ? 'Verifică documentul semnat și aplică semnătura ta pentru a-l finaliza.'
        : 'Verifică datele din document și semnează electronic.',
    }
  }

  const signedRoles = new Set(doc.signatures.map((s) => s.signerRole))
  const pendingOther = doc.requiredSigners.find((r) => !signedRoles.has(r.role))
  const waitingLabel = pendingOther ? ROLE_DISPLAY_WAITING[pendingOther.role] : 'În așteptare'

  return {
    status: 'WAITING_OTHER',
    badgeLabel: waitingLabel,
    whoActsLabel: pendingOther
      ? `Ai semnat. Acum așteptăm semnătura: ${pendingOther.label}.`
      : 'Documentul este în așteptarea celorlalte părți.',
    ctaLabel: 'Vezi documentul',
    canViewerSignNow: false,
    viewerSignRole: null,
    nextStepExplanation: pendingOther
      ? `Tu ai terminat partea ta. Urmează ca ${pendingOther.label} să contrasemneze.`
      : 'Așteaptă confirmarea celorlalte părți.',
  }
}

export function computeJourneySteps(params: {
  viewerRole: AccountRole
  viewerUserId: string
  viewerEmail: string
  hasScheduledViewing: boolean
  documents: SignedDocumentSummary[]
  viewingId?: string | null
}): ComputedJourneyStep[] {
  const defs = getJourneyStepsForRole(params.viewerRole)
  const scopedDocs = params.viewingId
    ? params.documents.filter((d) => !d.viewingId || d.viewingId === params.viewingId)
    : params.documents

  return defs.map((def) => {
    if (def.id === 'viewing') {
      return {
        ...def,
        status: params.hasScheduledViewing ? 'COMPLETED' : 'ACTION_REQUIRED',
        badgeLabel: params.hasScheduledViewing ? 'Finalizat' : 'Pasul 1',
        whoActsLabel: params.hasScheduledViewing
          ? 'Vizionarea este confirmată în dosar'
          : 'Alege o proprietate și programează o vizionare',
        ctaLabel: params.hasScheduledViewing ? 'Vezi vizionarea' : 'Programează vizionare',
        document: null,
        canViewerSignNow: false,
        viewerSignRole: null,
      }
    }

    const kinds = [def.documentKind, ...(def.altDocumentKinds || [])].filter(Boolean) as InteractiveDocumentKind[]
    const matchedDoc = scopedDocs.find((d) => kinds.includes(d.kind)) ?? null

    if (!matchedDoc) {
      return {
        ...def,
        status: 'NOT_STARTED',
        badgeLabel: 'Urmează',
        whoActsLabel: 'Încă nu a fost completat',
        ctaLabel: 'Începe documentul',
        document: null,
        canViewerSignNow: false,
        viewerSignRole: null,
      }
    }

    const assessed = assessDocumentForViewer(
      matchedDoc,
      params.viewerRole,
      params.viewerUserId,
      params.viewerEmail,
    )

    return {
      ...def,
      status: assessed.status,
      badgeLabel: assessed.badgeLabel,
      whoActsLabel: assessed.whoActsLabel,
      ctaLabel: assessed.ctaLabel,
      document: matchedDoc,
      canViewerSignNow: assessed.canViewerSignNow,
      viewerSignRole: assessed.viewerSignRole,
    }
  })
}

export function buildStaffTodoQueue(
  documents: SignedDocumentSummary[],
  staffUserId: string,
  staffEmail: string,
): StaffTodoItem[] {
  const items: StaffTodoItem[] = []
  for (const doc of documents) {
    if (doc.status === 'SIGNED') continue
    const assessed = assessDocumentForViewer(doc, 'AGENT', staffUserId, staffEmail)
    if (assessed.canViewerSignNow) {
      items.push({
        document: doc,
        priority: 'SIGN_NOW',
        badgeLabel: 'Așteaptă semnătura ta',
        summary: doc.signatures.length > 0
          ? `${doc.signatures[0].signerName} a semnat — contrasemnează pentru finalizare`
          : 'Document pregătit pentru semnătura agentului',
        ctaLabel: 'Deschide și contrasemnează',
      })
    } else {
      items.push({
        document: doc,
        priority: 'WAITING_CLIENT',
        badgeLabel: assessed.badgeLabel,
        summary: assessed.whoActsLabel,
        ctaLabel: 'Vezi status',
      })
    }
  }
  return items.sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'SIGN_NOW' ? -1 : 1))
}
