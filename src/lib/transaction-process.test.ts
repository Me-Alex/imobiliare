import { describe, expect, it } from 'vitest'
import { getTransactionProcess } from './transaction-process'
import { getViewingProcessGroup, getViewingGuidance } from './viewing-guidance'
import { isDealRequirementActionableFor, type DealRoom, type DealRequirement } from './transaction-workspace'

const room = (patch: Partial<DealRoom> = {}): DealRoom => ({
  id: 'deal', property_id: 'property', title: 'Home', stage: 'NEW', status: 'OPEN', primary_client_id: 'client', owner_id: 'owner', agent_id: 'agent',
  created_at: '', updated_at: '', ...patch,
})
const visit = (decision: boolean | null) => room({
  deal_appointments: [{ appointment_id: 'visit', appointments: {
    id: 'visit', requested_at: '2026-09-01', status: 'COMPLETED', would_proceed: decision, rating: 5,
  } }] as DealRoom['deal_appointments'],
})
describe('coherent account process', () => {
  it('guides the primary client by their role in the room rather than their account default', () => {
    expect(getTransactionProcess(visit(true), 'OWNER', 'client')).toMatchObject({ phase: 'negotiation', actionable: true, actor: 'Tu' })
    expect(getTransactionProcess(visit(null), 'AGENT', 'client')).toMatchObject({ phase: 'decision', actionable: true })
  })
  it('does not assign staff work to a guest with a global agent account', () => {
    const dossier = room({ property_offers: [{ id: 'offer', status: 'ACCEPTED' }] as DealRoom['property_offers'] })
    expect(getTransactionProcess(dossier, 'AGENT', 'guest')).toMatchObject({ actionable: false, target: 'documents' })
  })
  it('allows only the assigned agent or administrator to manage closing', () => {
    const dossier = room({ property_offers: [{ id: 'offer', status: 'ACCEPTED' }] as DealRoom['property_offers'],
      deal_document_requirements: [{ id: 'requirement', document_type: 'ID', label: 'Identity', responsible_role: 'CLIENT', status: 'WAIVED' }],
      deal_participants: [{ profile_id: 'participant', participant_role: 'AGENT', attendance_status: 'CONFIRMED' }],
    })
    expect(getTransactionProcess(dossier, 'CLIENT', 'agent')).toMatchObject({ actionable: true, target: 'next' })
    expect(getTransactionProcess(dossier, 'AGENT', 'participant')).toMatchObject({ actionable: false, target: 'documents' })
  })
  it('does not mistake an administrative contract stage for an accepted offer', () => {
    expect(getTransactionProcess(room({ stage: 'CONTRACT' }), 'CLIENT', 'client').phase).toBe('viewing')
  })
  it('keeps the client decision distinct from negotiation', () => {
    expect(getTransactionProcess(visit(null), 'CLIENT', 'client')).toMatchObject({ phase: 'decision', actionable: true, target: 'viewings' })
    expect(getTransactionProcess(visit(null), 'OWNER', 'owner').actionable).toBe(false)
    expect(getTransactionProcess(visit(true), 'CLIENT', 'client')).toMatchObject({ phase: 'negotiation', target: 'offers' })
    expect(getTransactionProcess(visit(false), 'CLIENT', 'client').phase).toBe('decision')
  })
  it('never requests new action on a closed room', () => {
    expect(getTransactionProcess(room({ stage: 'CLOSED_LOST' }), 'ADMIN', 'admin')).toMatchObject({ phase: 'closed', actionable: false, target: 'activity' })
  })
  it('keeps undecided and positive visits out of the archive', () => {
    expect(getViewingProcessGroup({ status: 'completed', wouldProceed: undefined })).toBe('followup')
    expect(getViewingProcessGroup({ status: 'completed', wouldProceed: false })).toBe('history')
    expect(getViewingProcessGroup({ status: 'completed', wouldProceed: true, rating: 5 })).toBe('followup')
    expect(getViewingProcessGroup({ status: 'completed', wouldProceed: false, rating: 5 })).toBe('history')
    expect(getViewingProcessGroup({ status: 'confirmed' })).toBe('active')
  })
  it('asks the client for a decision and staff to wait', () => {
    expect(getViewingGuidance({ status: 'completed' }, 'client').action).toBe('feedback')
    expect(getViewingGuidance({ status: 'completed' }, 'staff').title).toContain('decizia clientului')
    expect(getViewingGuidance({ status: 'completed', wouldProceed: true }, 'staff').action).toBe('deal_room')
  })
  it('honors an explicit assignee over a shared role', () => {
    const requirement: DealRequirement = { id: 'r', document_type: 'ID', label: 'Identity', responsible_role: 'CLIENT', assigned_to: 'other', status: 'MISSING' }
    expect(isDealRequirementActionableFor(requirement, 'CLIENT', 'client')).toBe(false)
    expect(isDealRequirementActionableFor(requirement, 'CLIENT', 'other')).toBe(true)
  })
  it('treats received documents as agent review, not another upload', () => {
    const requirement: DealRequirement = { id: 'r', document_type: 'ID', label: 'Identity', responsible_role: 'CLIENT', status: 'UPLOADED',
      client_documents: { id: 'doc', title: 'Identity', type: 'ID', status: 'UPLOADED', version: 1 } }
    expect(isDealRequirementActionableFor(requirement, 'CLIENT', 'client')).toBe(false)
    expect(isDealRequirementActionableFor(requirement, 'AGENT', 'agent')).toBe(true)
    const accepted = room({ property_offers: [{ id: 'offer', status: 'ACCEPTED' }] as DealRoom['property_offers'], deal_document_requirements: [requirement] })
    expect(getTransactionProcess(accepted, 'CLIENT', 'client')).toMatchObject({ phase: 'contract', actor: 'Agentul', actionable: false })
    expect(getTransactionProcess(accepted, 'AGENT', 'agent').actionable).toBe(true)
  })

})
