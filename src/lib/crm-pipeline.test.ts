import { describe, expect, it } from 'vitest'
import {
  allowedLeadMoves, buildPipelineBoard, buildStaleQueue, classifyLeadStatus,
  planBulkFollowUpAction, planBulkLeadMove, snoozeDueAt,
  BULK_ACTION_LIMIT, type PipelineDeal, type PipelineFollowUp, type PipelineLead,
} from './crm-pipeline'

const NOW = new Date('2026-12-29T12:00:00.000Z')
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86400000).toISOString()

function lead(partial: Partial<PipelineLead> & { id: string }): PipelineLead {
  return { status: 'NEW', created_at: daysAgo(1), ...partial }
}

describe('classifyLeadStatus', () => {
  it('folds CONTACTED into QUALIFIED and keeps terminal/unknown exact', () => {
    expect(classifyLeadStatus('CONTACTED')).toEqual({ kind: 'stage', stage: 'QUALIFIED' })
    expect(classifyLeadStatus('VIEWING')).toEqual({ kind: 'stage', stage: 'VIEWING' })
    expect(classifyLeadStatus('WON')).toEqual({ kind: 'terminal', status: 'WON' })
    expect(classifyLeadStatus('CLOSED')).toEqual({ kind: 'terminal', status: 'CLOSED' })
    // Never guessed into NEW.
    expect(classifyLeadStatus('ARCHIVED')).toEqual({ kind: 'unknown', status: 'ARCHIVED' })
    expect(classifyLeadStatus('')).toEqual({ kind: 'unknown', status: '' })
  })
})

describe('buildPipelineBoard', () => {
  it('counts real stages, terminals, unknowns and deals separately', () => {
    const leads = [
      lead({ id: 'a', status: 'NEW' }), lead({ id: 'b', status: 'CONTACTED' }),
      lead({ id: 'c', status: 'OFFER' }), lead({ id: 'd', status: 'WON' }),
      lead({ id: 'e', status: 'LOST' }), lead({ id: 'f', status: '???' }),
    ]
    const deals: PipelineDeal[] = [
      { id: 'd1', title: 'A', stage: 'VIEWING', status: 'ACTIVE' },
      { id: 'd2', title: 'B', stage: 'CLOSED_WON', status: 'CLOSED' },
      { id: 'd3', title: 'C', stage: 'OFFER', status: 'ON_HOLD' },
      { id: 'd4', title: 'D', stage: 'BOGUS', status: 'ACTIVE' },
    ]
    const board = buildPipelineBoard(leads, deals)
    expect(board.activeLeadCount).toBe(3)
    expect(board.columns.map((c) => [c.stage, c.leadCount, c.dealCount])).toEqual([
      ['NEW', 1, 0], ['QUALIFIED', 1, 0], ['VIEWING', 0, 1], ['OFFER', 1, 1], ['CONTRACT', 0, 0],
    ])
    expect(board.terminalLeadCounts).toEqual({ WON: 1, CLOSED: 0, LOST: 1 })
    expect(board.unknownLeadCount).toBe(1)
    expect(board.closedDealCount).toBe(1)
    expect(board.onHoldDealCount).toBe(1)
    expect(board.unknownDealCount).toBe(1)
  })

  it('empty input yields zeroed columns, no invented rows', () => {
    const board = buildPipelineBoard([], [])
    expect(board.activeLeadCount).toBe(0)
    expect(board.columns.every((c) => c.leadCount === 0 && c.dealCount === 0)).toBe(true)
  })
})

describe('allowedLeadMoves', () => {
  it('only adjacent moves; none for terminal, unknown or past CONTRACT', () => {
    expect(allowedLeadMoves(lead({ id: 'a', status: 'NEW' }))).toEqual(['QUALIFIED'])
    expect(allowedLeadMoves(lead({ id: 'a', status: 'VIEWING' }))).toEqual(['QUALIFIED', 'OFFER'])
    expect(allowedLeadMoves(lead({ id: 'a', status: 'CONTRACT' }))).toEqual(['OFFER'])
    expect(allowedLeadMoves(lead({ id: 'a', status: 'CONTACTED' }))).toEqual(['NEW', 'VIEWING'])
    expect(allowedLeadMoves(lead({ id: 'a', status: 'WON' }))).toEqual([])
    expect(allowedLeadMoves(lead({ id: 'a', status: 'NOPE' }))).toEqual([])
  })
})

describe('buildStaleQueue', () => {
  const followUp = (partial: Partial<PipelineFollowUp> & { id: string }): PipelineFollowUp => ({
    lead_id: 'l1', assigned_to: 'agent', due_at: daysAgo(1), status: 'OPEN', ...partial,
  })

  it('tiers follow-ups at the explicit 3/7-day thresholds', () => {
    const queue = buildStaleQueue([], [
      followUp({ id: 'f1', due_at: daysAgo(1) }),
      followUp({ id: 'f2', due_at: daysAgo(3) }),
      followUp({ id: 'f3', due_at: daysAgo(7) }),
      followUp({ id: 'f4', due_at: daysAgo(30), status: 'DONE' }),
      followUp({ id: 'f5', due_at: new Date(NOW.getTime() + 86400000).toISOString() }),
    ], NOW)
    expect(queue.entries.map((e) => [e.id, e.severity, e.ageDays])).toEqual([
      ['f3', 'critical', 7], ['f2', 'stale', 3], ['f1', 'overdue', 1],
    ])
    expect(queue.counts).toEqual({ overdue: 1, stale: 1, critical: 1 })
    expect(queue.total).toBe(3)
  })

  it('flags leads untouched ≥7/14 days and whether a follow-up exists', () => {
    const leads = [
      lead({ id: 'l1', name: 'Ana', status: 'QUALIFIED', last_contact_at: daysAgo(8) }),
      lead({ id: 'l2', name: 'Bob', status: 'NEW', created_at: daysAgo(20), last_contact_at: null }),
      lead({ id: 'l3', name: 'Cal', status: 'WON', last_contact_at: daysAgo(40) }),
      lead({ id: 'l4', name: 'Dan', status: 'NEW', last_contact_at: daysAgo(6) }),
      lead({ id: 'l5', name: 'Ela', status: 'NEW', created_at: 'not-a-date', last_contact_at: null }),
    ]
    const queue = buildStaleQueue(leads, [followUp({ id: 'f1', lead_id: 'l1', due_at: daysAgo(0) })], NOW)
    // f1 due exactly now is not past due; only the two stale leads remain.
    expect(queue.entries.map((e) => [e.id, e.severity, e.hasOpenFollowUp])).toEqual([
      ['l2', 'critical', false], ['l1', 'stale', true],
    ])
  })

  it('bounds entries but keeps the true total', () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      followUp({ id: `f${i}`, due_at: daysAgo(10) }))
    const queue = buildStaleQueue([], many, NOW, 50)
    expect(queue.entries).toHaveLength(50)
    expect(queue.total).toBe(60)
  })
})

describe('bulk planning', () => {
  it('bulk move: adjacent only, reasons for every skip, deduped', () => {
    const leads = [
      lead({ id: 'a', status: 'NEW' }), lead({ id: 'b', status: 'VIEWING' }),
      lead({ id: 'c', status: 'LOST' }), lead({ id: 'd', status: '???' }),
    ]
    const plan = planBulkLeadMove(leads, ['a', 'a', 'b', 'c', 'd', 'ghost'], 'QUALIFIED')
    expect(plan.eligible.map((l) => l.id)).toEqual(['a', 'b'])
    expect(plan.skipped).toEqual([
      { id: 'c', reason: 'terminal' },
      { id: 'd', reason: 'unknown_status' },
      { id: 'ghost', reason: 'not_found' },
    ])
    // NEW -> VIEWING skips a stage: not adjacent.
    expect(planBulkLeadMove(leads, ['a'], 'VIEWING').skipped)
      .toEqual([{ id: 'a', reason: 'not_adjacent' }])
  })

  it('bulk move caps eligible rows at the limit and reports the rest', () => {
    const leads = Array.from({ length: BULK_ACTION_LIMIT + 5 }, (_, i) =>
      lead({ id: `l${i}`, status: 'NEW' }))
    const plan = planBulkLeadMove(leads, leads.map((l) => l.id), 'QUALIFIED')
    expect(plan.eligible).toHaveLength(BULK_ACTION_LIMIT)
    expect(plan.skipped).toHaveLength(5)
    expect(plan.skipped.every((s) => s.reason === 'over_limit')).toBe(true)
  })

  it('bulk follow-up: OPEN only', () => {
    const items: PipelineFollowUp[] = [
      { id: 'f1', lead_id: 'a', assigned_to: 'x', due_at: daysAgo(1), status: 'OPEN' },
      { id: 'f2', lead_id: 'a', assigned_to: 'x', due_at: daysAgo(1), status: 'DONE' },
      { id: 'f3', lead_id: 'a', assigned_to: 'x', due_at: daysAgo(1), status: 'CANCELLED' },
    ]
    const plan = planBulkFollowUpAction(items, ['f1', 'f2', 'f3', 'ghost'])
    expect(plan.eligible.map((i) => i.id)).toEqual(['f1'])
    expect(plan.skipped.map((s) => s.reason)).toEqual(['not_open', 'not_open', 'not_found'])
  })
})

describe('snoozeDueAt', () => {
  it('lands at 10:00 local for supported spans only', () => {
    const due = snoozeDueAt(1, new Date(2026, 11, 29, 15, 30))
    expect(due).not.toBeNull()
    const parsed = new Date(due as string)
    expect([parsed.getDate(), parsed.getHours(), parsed.getMinutes()]).toEqual([30, 10, 0])
    expect(snoozeDueAt(2, NOW)).toBeNull()
    expect(snoozeDueAt(0, NOW)).toBeNull()
    expect(snoozeDueAt(-7, NOW)).toBeNull()
  })
})
