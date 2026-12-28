import { describe, expect, it } from 'vitest'
import { buildCaseChecklist, buildCaseTimeline, caseLastActivity, documentReadiness } from './case-file'
import type { DealRoom } from './transaction-workspace'

function room(overrides: Partial<DealRoom> = {}): DealRoom {
  return {
    id: 'deal-1', property_id: 'prop-1', title: 'Apartament Test', stage: 'VIEWING', status: 'ACTIVE',
    created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-02T10:00:00.000Z',
    deal_appointments: [], deal_document_requirements: [], deal_events: [], property_offers: [],
    ...overrides,
  }
}

const visit = {
  appointment_id: 'appt-1',
  appointments: {
    id: 'appt-1', requested_at: '2026-12-03T10:00:00.000Z', start_at: '2026-12-05T10:00:00.000Z',
    status: 'COMPLETED', completed_at: '2026-12-05T11:00:00.000Z',
    rating: 4, feedback: 'Luminos', would_proceed: true, client_name: 'Client', staff_name: 'Agent',
  },
}

describe('buildCaseTimeline', () => {
  it('merges evidence newest-first and never invents events', () => {
    const timeline = buildCaseTimeline(room({ deal_appointments: [visit] }))
    expect(timeline.map(entry => entry.kind)).toEqual(['feedback', 'vizionare', 'vizionare', 'dosar'])
    expect(timeline[0]?.detail).toContain('Notă 4/5')
  })

  it('includes offer submission and terminal status change', () => {
    const timeline = buildCaseTimeline(room({
      property_offers: [{
        id: 'offer-1', offer_kind: 'OFFER', offer_price: 145000, list_price: 150000, currency: 'EUR',
        status: 'ACCEPTED', submitted_at: '2026-12-06T10:00:00.000Z',
        created_at: '2026-12-06T10:00:00.000Z', updated_at: '2026-12-07T10:00:00.000Z',
      }],
    }))
    expect(timeline[0]?.title).toContain('acceptat')
    expect(timeline[1]?.title).toContain('Ofertă')
  })

  it('skips undated or invalid records', () => {
    const timeline = buildCaseTimeline(room({
      deal_events: [{ id: 1, event_type: 'NOTE', summary: 'Notă', created_at: 'invalid' }],
    }))
    expect(timeline).toHaveLength(1)
  })
})

describe('caseLastActivity', () => {
  it('uses the newest evidence or room update', () => {
    expect(caseLastActivity(room({ deal_appointments: [visit] }))).toBe('2026-12-05T11:00:00.000Z')
    expect(caseLastActivity(room())).toBe('2026-12-02T10:00:00.000Z')
  })
  it('includes extra activity times (latest deal message) and ignores invalid ones', () => {
    expect(caseLastActivity(room(), ['2026-12-20T09:00:00.000Z', null, 'nu-i-data']))
      .toBe('2026-12-20T09:00:00.000Z')
    expect(caseLastActivity(room(), ['2026-11-01T09:00:00.000Z']))
      .toBe('2026-12-02T10:00:00.000Z')
  })
})

describe('buildCaseChecklist', () => {
  it('marks only evidenced steps done and one current step', () => {
    const steps = buildCaseChecklist(room({ deal_appointments: [visit] }))
    expect(steps.find(step => step.key === 'viewing')?.state).toBe('done')
    expect(steps.find(step => step.key === 'feedback')?.state).toBe('done')
    expect(steps.find(step => step.key === 'offer')?.state).toBe('current')
    expect(steps.filter(step => step.state === 'current')).toHaveLength(1)
  })

  it('closed-lost skips unfinished steps instead of completing them', () => {
    const steps = buildCaseChecklist(room({ stage: 'CLOSED_LOST', status: 'CLOSED_LOST' }))
    expect(steps.every(step => step.state === 'skipped' || step.state === 'done')).toBe(true)
    expect(steps.find(step => step.key === 'closing')?.state).toBe('skipped')
  })

  it('blocked documents surface as blocked', () => {
    const steps = buildCaseChecklist(room({
      deal_appointments: [visit],
      property_offers: [{
        id: 'offer-1', offer_kind: 'OFFER', offer_price: 1, list_price: 2, currency: 'EUR',
        status: 'ACCEPTED', created_at: '2026-12-06T10:00:00.000Z',
      }],
      deal_document_requirements: [{
        id: 'req-1', document_type: 'ID', label: 'Act identitate', responsible_role: 'CLIENT', status: 'REJECTED',
      }],
    }))
    expect(steps.find(step => step.key === 'documents')?.state).toBe('blocked')
  })
})

describe('documentReadiness', () => {
  it('reports null percent without a checklist', () => {
    expect(documentReadiness(room()).percent).toBeNull()
  })

  it('counts complete and awaiting-signature documents', () => {
    const readiness = documentReadiness(room({
      deal_document_requirements: [
        { id: 'r1', document_type: 'ID', label: 'ID', responsible_role: 'CLIENT', status: 'APPROVED' },
        {
          id: 'r2', document_type: 'CONTRACT', label: 'Contract', responsible_role: 'AGENT', status: 'UPLOADED',
          client_documents: {
            id: 'd2', title: 'Contract', type: 'CONTRACT', status: 'READY_TO_SIGN', version: 1,
            document_signers: [{ id: 's1', user_id: 'u1', signer_role: 'CLIENT', status: 'PENDING' }],
          },
        },
      ],
    }))
    expect(readiness).toMatchObject({ total: 2, complete: 1, awaitingSignature: 1, percent: 50 })
  })
})
