import { describe, expect, it } from 'vitest'
import {
  buildMilestoneIcs, canManageMilestones, isDealMilestonesMissingError,
  milestoneDisplay, milestoneDueList, milestoneEvidence, milestoneReminderText,
  normalizeMilestoneRows, planTemplateMilestones, summarizeMilestones,
  validateMilestoneDraft, type DealMilestone, type MilestoneEvidenceState,
} from './deal-milestones'
import type { DealRoom } from './transaction-workspace-core'

function room(overrides: Partial<DealRoom> = {}): DealRoom {
  return {
    id: 'deal-1', property_id: 'prop-1', title: 'Apartament Test', stage: 'OFFER',
    status: 'ACTIVE', agent_id: 'agent-1',
    created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-02T10:00:00.000Z',
    deal_appointments: [], deal_document_requirements: [], deal_events: [],
    property_offers: [], ...overrides,
  }
}

function milestone(overrides: Partial<DealMilestone> = {}): DealMilestone {
  return {
    id: 'm-1', dealId: 'deal-1', templateKind: null, templateKey: null,
    title: 'Semnare', stage: 'CONTRACT', responsibleRole: 'AGENT',
    dueDate: '2027-01-10', status: 'pending', evidenceKey: null, note: null,
    sortOrder: 0, createdBy: 'agent-1', completedBy: null, completedAt: null,
    completionNote: null, createdAt: '2026-12-30T10:00:00.000Z',
    updatedAt: '2026-12-30T10:00:00.000Z', ...overrides,
  }
}

const noEvidence: MilestoneEvidenceState = {
  viewing_completed: false, feedback_recorded: false, offer_accepted: false,
  documents_complete: false, signatures_complete: false, closed_won: false,
}
const TODAY = '2027-01-05'

describe('normalizeMilestoneRows', () => {
  const base = {
    id: 'm-1', deal_id: 'deal-1', template_kind: 'sale', template_key: 'signing',
    title: 'Semnare', stage: 'CONTRACT', responsible_role: 'AGENT',
    due_date: '2027-01-10', status: 'pending', evidence_key: null, note: null,
    sort_order: 5, created_by: 'agent-1', completed_by: null, completed_at: null,
    completion_source: null, completion_note: null,
    created_at: '2026-12-30T10:00:00.000Z', updated_at: '2026-12-30T10:00:00.000Z',
  }
  it('keeps a valid row and sorts by sort_order', () => {
    const { milestones, dropped } = normalizeMilestoneRows([
      { ...base, id: 'm-2', sort_order: 9 }, base,
    ])
    expect(dropped).toBe(0)
    expect(milestones.map(m => m.id)).toEqual(['m-1', 'm-2'])
  })
  it('drops invalid rows instead of repairing them', () => {
    const { milestones, dropped } = normalizeMilestoneRows([
      { ...base, due_date: '2027-02-30' },
      { ...base, id: 'm-2', status: 'DONE' },
      { ...base, id: 'm-3', evidence_key: 'paid' },
      { ...base, id: 'm-4', title: '  ' },
      'nope',
    ])
    expect(milestones).toHaveLength(0)
    expect(dropped).toBe(5)
  })
  it('drops a stored done without manual who/when, and pending with completion fields', () => {
    const { dropped } = normalizeMilestoneRows([
      { ...base, status: 'done' },
      { ...base, id: 'm-2', status: 'done', completion_source: 'evidence',
        completed_by: 'agent-1', completed_at: '2027-01-01T10:00:00.000Z' },
      { ...base, id: 'm-3', completed_by: 'agent-1' },
    ])
    expect(dropped).toBe(3)
  })
})

describe('planTemplateMilestones', () => {
  it('creates pending rows at anchor + editable offsets, never done', () => {
    const { rows, skippedKeys } = planTemplateMilestones({
      kind: 'sale', selectedKeys: ['offer_accepted', 'signing'],
      offsets: { signing: 30 }, anchorDate: '2027-01-01', existing: [],
      dealId: 'deal-1', createdBy: 'agent-1',
    })
    expect(skippedKeys).toEqual([])
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      template_key: 'offer_accepted', due_date: '2027-01-04',
      status: 'pending', evidence_key: 'offer_accepted',
    })
    expect(rows[1]).toMatchObject({ template_key: 'signing', due_date: '2027-01-31' })
  })
  it('skips already-applied items and invalid offsets, reporting both', () => {
    const { rows, skippedKeys } = planTemplateMilestones({
      kind: 'sale', selectedKeys: ['viewing', 'signing', 'handover'],
      offsets: { signing: 1.5, handover: 9999 }, anchorDate: '2027-01-01',
      existing: [{ templateKind: 'sale', templateKey: 'viewing' }],
      dealId: 'deal-1', createdBy: 'agent-1',
    })
    expect(rows).toHaveLength(0)
    expect(skippedKeys).toEqual(['viewing', 'signing', 'handover'])
  })
  it('same key in another template kind does not block applying', () => {
    const { rows } = planTemplateMilestones({
      kind: 'rent', selectedKeys: ['viewing'], anchorDate: '2027-01-01',
      existing: [{ templateKind: 'sale', templateKey: 'viewing' }],
      dealId: 'deal-1', createdBy: 'agent-1',
    })
    expect(rows).toHaveLength(1)
  })
  it('invalid anchor date plans nothing', () => {
    const { rows, skippedKeys } = planTemplateMilestones({
      kind: 'sale', selectedKeys: ['viewing'], anchorDate: '2027-13-01',
      existing: [], dealId: 'deal-1', createdBy: 'agent-1',
    })
    expect(rows).toHaveLength(0)
    expect(skippedKeys).toEqual(['viewing'])
  })
})

describe('milestoneEvidence', () => {
  it('derives only from records that exist', () => {
    expect(milestoneEvidence(room())).toEqual(noEvidence)
    const evidence = milestoneEvidence(room({
      stage: 'CLOSED_WON',
      property_offers: [{
        id: 'o-1', offer_kind: 'OFFER', offer_price: 100, list_price: 110,
        currency: 'EUR', status: 'ACCEPTED', created_at: '2026-12-03T10:00:00.000Z',
      }],
      deal_document_requirements: [{
        id: 'r-1', document_type: 'ownership_title', label: 'Act',
        responsible_role: 'OWNER', status: 'APPROVED',
      }],
    }))
    expect(evidence.offer_accepted).toBe(true)
    expect(evidence.documents_complete).toBe(true)
    expect(evidence.signatures_complete).toBe(true)
    expect(evidence.closed_won).toBe(true)
    expect(evidence.viewing_completed).toBe(false)
  })
  it('no requirements means documents are not complete', () => {
    expect(milestoneEvidence(room()).documents_complete).toBe(false)
  })
})

describe('milestoneDisplay honesty', () => {
  it('evidence satisfied shows done from the record, even if stored skipped', () => {
    const display = milestoneDisplay(
      milestone({ evidenceKey: 'offer_accepted', status: 'skipped' }),
      { ...noEvidence, offer_accepted: true }, TODAY)
    expect(display.state).toBe('done_evidence')
    expect(display.detail).toContain('ofertă acceptată')
    expect(display.detail).toContain('sărit')
  })
  it('manual done is labelled manual and notes missing evidence', () => {
    const display = milestoneDisplay(
      milestone({
        evidenceKey: 'offer_accepted', status: 'done',
        completedBy: 'agent-1', completedAt: '2027-01-04T10:00:00.000Z',
      }), noEvidence, TODAY)
    expect(display.state).toBe('done_manual')
    expect(display.label).toContain('confirmat manual')
    expect(display.detail).toContain('neverificată')
    expect(display.detail).toContain('nu confirmă încă')
  })
  it('date states walk overdue / today / soon / upcoming / no date', () => {
    expect(milestoneDisplay(milestone({ dueDate: '2027-01-01' }), noEvidence, TODAY).state)
      .toBe('overdue')
    expect(milestoneDisplay(milestone({ dueDate: TODAY }), noEvidence, TODAY).state)
      .toBe('due_today')
    expect(milestoneDisplay(milestone({ dueDate: '2027-01-12' }), noEvidence, TODAY).state)
      .toBe('due_soon')
    expect(milestoneDisplay(milestone({ dueDate: '2027-01-13' }), noEvidence, TODAY).state)
      .toBe('upcoming')
    expect(milestoneDisplay(milestone({ dueDate: null }), noEvidence, TODAY).state)
      .toBe('no_date')
  })
})

describe('due list, summary, reminders', () => {
  const rows = [
    milestone({ id: 'overdue', dueDate: '2027-01-01' }),
    milestone({ id: 'soon', dueDate: '2027-01-09' }),
    milestone({ id: 'later', dueDate: '2027-02-01' }),
    milestone({ id: 'nodate', dueDate: null }),
    milestone({ id: 'done', dueDate: '2027-01-01', status: 'done',
      completedBy: 'agent-1', completedAt: '2027-01-02T10:00:00.000Z' }),
    milestone({ id: 'evidenced', dueDate: '2027-01-01', evidenceKey: 'offer_accepted' }),
  ]
  const evidence = { ...noEvidence, offer_accepted: true }
  it('due list is open + overdue/within 7 days, computed on open', () => {
    expect(milestoneDueList(rows, evidence, TODAY).map(m => m.id))
      .toEqual(['overdue', 'soon'])
  })
  it('summary separates evidence-done from manual-done', () => {
    expect(summarizeMilestones(rows, evidence, TODAY)).toEqual({
      total: 6, doneEvidence: 1, doneManual: 1, skipped: 0, open: 4, overdue: 1,
    })
  })
  it('.ics includes today-or-later open only, counts exclusions, no scheduler claim', () => {
    const result = buildMilestoneIcs(rows, evidence, TODAY, 'Apartament Test',
      new Date('2027-01-05T08:00:00.000Z'))
    expect(result.included).toBe(2)
    expect(result.excludedPast).toBe(1)
    expect(result.excludedNoDate).toBe(1)
    expect(result.ics).toContain('DTSTART;VALUE=DATE:20270109')
    expect(result.ics).toContain('TRIGGER:-P1D')
    expect(result.ics).toContain('nu trimite mementouri automate')
    expect(result.ics).not.toContain('20270101')
  })
  it('reminder text asks rather than accuses', () => {
    const text = milestoneReminderText(rows[0] as DealMilestone, 'Apartament Test')
    expect(text).toContain('Dacă s-a rezolvat deja')
    expect(text).toContain('2027-01-01')
  })
})

describe('validation, permissions, grace', () => {
  it('validates drafts', () => {
    expect(validateMilestoneDraft({
      title: ' ', stage: null, responsibleRole: null, dueDate: null, note: null,
    }).ok).toBe(false)
    expect(validateMilestoneDraft({
      title: 'Semnare', stage: 'CONTRACT', responsibleRole: 'AGENT',
      dueDate: '2027-02-30', note: null,
    }).ok).toBe(false)
    expect(validateMilestoneDraft({
      title: 'Semnare', stage: 'CONTRACT', responsibleRole: 'AGENT',
      dueDate: '2027-03-01', note: null,
    }).ok).toBe(true)
  })
  it('only admin or the room agent manages milestones', () => {
    expect(canManageMilestones({ role: 'AGENT', userId: 'agent-1', room: room() })).toBe(true)
    expect(canManageMilestones({ role: 'AGENT', userId: 'other', room: room() })).toBe(false)
    expect(canManageMilestones({ role: 'CLIENT', userId: 'agent-1', room: room() })).toBe(true)
    expect(canManageMilestones({ role: 'ADMIN', userId: 'x', room: room() })).toBe(true)
    expect(canManageMilestones({ role: 'OWNER', userId: 'x', room: room() })).toBe(false)
  })
  it('detects the pre-migration missing table', () => {
    expect(isDealMilestonesMissingError({ code: '42P01' })).toBe(true)
    expect(isDealMilestonesMissingError({ code: 'PGRST205' })).toBe(true)
    expect(isDealMilestonesMissingError({ message: 'relation deal_milestones missing' }))
      .toBe(true)
    expect(isDealMilestonesMissingError({ code: '42501', message: 'denied' })).toBe(false)
    expect(isDealMilestonesMissingError(null)).toBe(false)
  })
})
