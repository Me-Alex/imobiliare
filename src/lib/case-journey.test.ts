import { describe, expect, it } from 'vitest'
import { computeCaseJourney, computeViewingMilestones } from './case-journey'

describe('computeCaseJourney — unified 4-stage flow', () => {
  it('starts at stage 1 (viewing) when viewing is pending or confirmed', () => {
    const res = computeCaseJourney({
      activeWorkspace: 'viewing',
      viewingStatus: 'confirmed',
    })
    expect(res.recommendedStageId).toBe('viewing')
    expect(res.stages[0].state).toBe('current')
    expect(res.stages[0].badge).toBe('Confirmată')
    expect(res.stages[1].state).toBe('upcoming')
  })

  it('advances to documents or offer once viewing is completed', () => {
    const res = computeCaseJourney({
      activeWorkspace: 'documents',
      viewingStatus: 'completed',
      hasActiveOffer: true,
      dealStage: 'OFFER',
    })
    expect(res.stages[0].state).toBe('complete')
    expect(res.recommendedStageId).toBe('offer')
    expect(res.stages[1].badge).toBe('În negociere')
  })

  it('prioritizes stage 4 (signature) immediately when a document awaits user signature', () => {
    const res = computeCaseJourney({
      activeWorkspace: 'documents',
      viewingStatus: 'completed',
      hasAcceptedOffer: true,
      dealStage: 'CONTRACT',
      documentsCount: 2,
      pendingSignaturesCount: 1,
    })
    expect(res.recommendedStageId).toBe('signature')
    expect(res.stages[3].badge).toBe('1 de semnat')
    expect(res.summaryHeadline).toContain('1 document pregătit pentru semnare')
  })

  it('marks all 4 stages complete when viewing, offer, documents, and signatures are finished', () => {
    const res = computeCaseJourney({
      activeWorkspace: 'signature',
      viewingStatus: 'completed',
      hasAcceptedOffer: true,
      dealStage: 'CONTRACT',
      documentsCount: 2,
      pendingSignaturesCount: 0,
      signedDocumentsCount: 2,
    })
    expect(res.stages.every((s) => s.state === 'complete')).toBe(true)
  })

  it('marks cancelled viewings as closed without blocking archive lookup', () => {
    const res = computeCaseJourney({
      activeWorkspace: 'viewing',
      viewingStatus: 'cancelled_by_client',
      documentsCount: 1,
    })
    expect(res.isClosed).toBe(true)
    expect(res.stages[0].state).toBe('closed')
  })
})

describe('computeViewingMilestones', () => {
  it('tracks progression across 1. Solicitată -> 2. Confirmată -> 3. Check-in -> 4. Finalizată', () => {
    const checkedIn = computeViewingMilestones('checked_in')
    expect(checkedIn.cancelled).toBe(false)
    expect(checkedIn.milestones[0].done).toBe(true)
    expect(checkedIn.milestones[1].done).toBe(true)
    expect(checkedIn.milestones[2].active).toBe(true)
    expect(checkedIn.milestones[3].done).toBe(false)

    const completed = computeViewingMilestones('completed')
    expect(completed.milestones.every((m) => m.done)).toBe(true)
  })
})
