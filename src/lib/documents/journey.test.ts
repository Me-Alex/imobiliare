import { describe, expect, it } from 'vitest'
import {
  assessDocumentForViewer,
  buildStaffTodoQueue,
  computeJourneySteps,
  getJourneyStepsForRole,
  type SignedDocumentSummary,
} from './journey'

function makeDoc(overrides: Partial<SignedDocumentSummary> = {}): SignedDocumentSummary {
  const now = new Date().toISOString()
  return {
    id: 'doc-1',
    kind: 'viewing_report',
    title: 'Fișă de vizionare',
    documentNumber: 'HQS-2027-001',
    status: 'AWAITING_SIGNATURE',
    createdBy: 'u-client',
    viewingId: 'v-1',
    propertyId: 'p-1',
    fieldValues: {},
    renderedText: '',
    contentSha256: null,
    pdfStoragePath: null,
    requiredSigners: [
      { role: 'CLIENT', label: 'Client', userId: 'u-client', email: 'client@hqsimobiliare.ro' },
      { role: 'AGENT', label: 'Agent HQS', userId: null, email: null },
    ],
    createdAt: now,
    updatedAt: now,
    lockedAt: null,
    signatures: [],
    ...overrides,
  }
}

describe('Guided Document Journey — step-state logic for Client, Owner, and Agent/Admin', () => {
  it('returns 5 steps for CLIENT/AGENT and 4 owner-specific steps for OWNER', () => {
    expect(getJourneyStepsForRole('CLIENT').map((s) => s.id)).toEqual([
      'viewing',
      'viewing_report',
      'reservation_offer',
      'contract',
      'handover_protocol',
    ])
    expect(getJourneyStepsForRole('OWNER').map((s) => s.id)).toEqual([
      'owner_mandate',
      'reservation_offer',
      'rental_contract',
      'handover_protocol',
    ])
  })

  it('transitions viewing_report cleanly: Client signs -> Waiting on Agent -> Agent countersigns -> Completed', () => {
    const unsigned = makeDoc()
    const clientBefore = assessDocumentForViewer(unsigned, 'CLIENT', 'u-client', 'client@hqsimobiliare.ro')
    expect(clientBefore.status).toBe('ACTION_REQUIRED')
    expect(clientBefore.badgeLabel).toBe('Așteaptă semnătura ta')
    expect(clientBefore.canViewerSignNow).toBe(true)

    const partial = makeDoc({
      status: 'PARTIALLY_SIGNED',
      signatures: [
        {
          id: 's1',
          documentId: 'doc-1',
          signerUserId: 'u-client',
          signerRole: 'CLIENT',
          signerName: 'Elena Marinescu',
          signerEmail: 'client@hqsimobiliare.ro',
          signerPlace: 'București',
          signatureMethod: 'DRAWN',
          signatureDataUrl: 'data:image/png;base64,AA==',
          signatureTypedText: null,
          consentAccepted: true,
          consentText: 'ok',
          documentSha256: 'a'.repeat(64),
          ipAddress: '127.0.0.1',
          userAgent: 'test',
          signedAt: new Date().toISOString(),
        },
      ],
    })

    const clientAfter = assessDocumentForViewer(partial, 'CLIENT', 'u-client', 'client@hqsimobiliare.ro')
    expect(clientAfter.status).toBe('WAITING_OTHER')
    expect(clientAfter.badgeLabel).toBe('Așteaptă agentul')
    expect(clientAfter.canViewerSignNow).toBe(false)

    const agentView = assessDocumentForViewer(partial, 'AGENT', 'u-agent', 'agent@hqsimobiliare.ro')
    expect(agentView.status).toBe('ACTION_REQUIRED')
    expect(agentView.badgeLabel).toBe('Așteaptă semnătura ta')
    expect(agentView.ctaLabel).toBe('Contrasemnează')
    expect(agentView.canViewerSignNow).toBe(true)

    const completed = makeDoc({ status: 'SIGNED', signatures: partial.signatures })
    const doneView = assessDocumentForViewer(completed, 'CLIENT', 'u-client', 'client@hqsimobiliare.ro')
    expect(doneView.status).toBe('COMPLETED')
    expect(doneView.badgeLabel).toBe('Finalizat')
  })

  it('surfaces agent-sent documents as ACTION_REQUIRED for the recipient client by email', () => {
    const sentByAgent = makeDoc({
      createdBy: 'u-agent',
      status: 'AWAITING_SIGNATURE',
      requiredSigners: [
        { role: 'CLIENT', label: 'Client', userId: null, email: 'client@hqsimobiliare.ro' },
        { role: 'AGENT', label: 'Agent HQS', userId: 'u-agent', email: 'agent@hqsimobiliare.ro' },
      ],
    })

    const steps = computeJourneySteps({
      viewerRole: 'CLIENT',
      viewerUserId: 'u-client',
      viewerEmail: 'client@hqsimobiliare.ro',
      hasScheduledViewing: true,
      documents: [sentByAgent],
      viewingId: 'v-1',
    })
    expect(steps[0].status).toBe('COMPLETED')
    expect(steps[1].status).toBe('ACTION_REQUIRED')
    expect(steps[1].badgeLabel).toBe('Așteaptă semnătura ta')
  })

  it('orders staff "De făcut" queue with documents needing agent signature first', () => {
    const docWaitingAgent = makeDoc({
      id: 'd-agent',
      status: 'PARTIALLY_SIGNED',
      signatures: [
        {
          id: 's1',
          documentId: 'd-agent',
          signerUserId: 'u-client',
          signerRole: 'CLIENT',
          signerName: 'Elena Marinescu',
          signerEmail: 'client@hqsimobiliare.ro',
          signerPlace: 'București',
          signatureMethod: 'TYPED',
          signatureDataUrl: null,
          signatureTypedText: 'Elena Marinescu',
          consentAccepted: true,
          consentText: 'ok',
          documentSha256: 'a'.repeat(64),
          ipAddress: '127.0.0.1',
          userAgent: 'test',
          signedAt: new Date().toISOString(),
        },
      ],
    })
    const docWaitingClientOnly = makeDoc({
      id: 'd-client',
      kind: 'rental_contract',
      requiredSigners: [
        { role: 'OWNER', label: 'Proprietar', userId: null, email: 'owner@exemplu.ro' },
        { role: 'CLIENT', label: 'Client', userId: 'u-client', email: 'client@hqsimobiliare.ro' },
      ],
    })
    const docSigned = makeDoc({ id: 'd-done', status: 'SIGNED' })

    const queue = buildStaffTodoQueue([docWaitingClientOnly, docSigned, docWaitingAgent], 'u-agent', 'agent@hqsimobiliare.ro')
    expect(queue.map((q) => q.document.id)).toEqual(['d-agent', 'd-client'])
    expect(queue[0].priority).toBe('SIGN_NOW')
    expect(queue[1].priority).toBe('WAITING_CLIENT')
  })
})
