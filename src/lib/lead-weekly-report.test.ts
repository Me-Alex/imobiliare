import { describe, expect, it } from 'vitest'
import type { LeadSlaRow } from './lead-sla'
import { leadWeeklyReport } from './lead-weekly-report'

// Thursday 2026-12-31 (Europe/Bucharest); current week starts Mon 2026-12-28.
const NOW = new Date('2026-12-31T10:00:00+02:00')

function responded(createdAt: string, minutes: number, dueMinutes = 30): LeadSlaRow {
  const created = Date.parse(createdAt)
  return {
    status: 'CONTACTED',
    created_at: createdAt,
    first_response_at: new Date(created + minutes * 60_000).toISOString(),
    response_due_at: new Date(created + dueMinutes * 60_000).toISOString(),
  }
}

describe('leadWeeklyReport (Phase 94)', () => {
  it('empty input: honest empty weeks, no median, no delta', () => {
    const report = leadWeeklyReport([], { now: NOW })
    expect(report.weeks).toHaveLength(8)
    expect(report.hasAnyResponse).toBe(false)
    expect(report.medianDeltaMs).toBeNull()
    expect(report.weeks.every((w) => w.medianResponseMs === null)).toBe(true)
    expect(report.weeks[report.weeks.length - 1]?.isCurrentWeek).toBe(true)
    expect(report.weeks[report.weeks.length - 1]?.weekStart).toBe('2026-12-28')
  })

  it('median only at/above n=3; counts still shown below the floor', () => {
    const leads = [
      responded('2026-12-29T09:00:00+02:00', 10),
      responded('2026-12-29T10:00:00+02:00', 20),
      responded('2026-12-22T09:00:00+02:00', 10),
      responded('2026-12-22T10:00:00+02:00', 30),
      responded('2026-12-23T10:00:00+02:00', 50),
    ]
    const report = leadWeeklyReport(leads, { now: NOW })
    const current = report.weeks[report.weeks.length - 1]
    const lastWeek = report.weeks[report.weeks.length - 2]
    expect(current?.responded).toBe(2)
    expect(current?.medianResponseMs).toBeNull()
    expect(current?.medianSufficient).toBe(false)
    expect(lastWeek?.responded).toBe(3)
    expect(lastWeek?.medianResponseMs).toBe(30 * 60_000)
    expect(lastWeek?.withinTargetShare).toBeCloseTo(2 / 3)
    expect(lastWeek?.withinTargetSample).toBe(3)
  })

  it('unrecorded and awaiting leads are counted, never timed', () => {
    const leads: LeadSlaRow[] = [
      { status: 'CONTACTED', created_at: '2026-12-29T09:00:00+02:00', first_response_at: null },
      {
        status: 'NEW',
        created_at: '2026-12-30T09:00:00+02:00',
        first_response_at: null,
        response_due_at: '2026-12-30T09:30:00+02:00',
      },
    ]
    const report = leadWeeklyReport(leads, { now: NOW })
    const current = report.weeks[report.weeks.length - 1]
    expect(current?.leadsCreated).toBe(2)
    expect(current?.unrecorded).toBe(1)
    expect(current?.awaitingNow).toBe(1)
    expect(current?.overdueNow).toBe(1)
    expect(report.hasAnyResponse).toBe(false)
  })

  it('buckets by Bucharest week, not UTC (late Sunday stays in its week)', () => {
    // 2026-12-27 23:30 Bucharest = 21:30 UTC Sunday; week of Mon 2026-12-21.
    const report = leadWeeklyReport(
      [responded('2026-12-27T23:30:00+02:00', 15)],
      { now: NOW },
    )
    const week = report.weeks.find((w) => w.weekStart === '2026-12-21')
    expect(week?.leadsCreated).toBe(1)
    expect(week?.responded).toBe(1)
  })

  it('delta only between complete weeks that both clear the floor', () => {
    const leads = [
      // Week of 2026-12-14: median 60m. Week of 2026-12-21: median 30m.
      responded('2026-12-15T09:00:00+02:00', 40),
      responded('2026-12-15T10:00:00+02:00', 60),
      responded('2026-12-16T10:00:00+02:00', 80),
      responded('2026-12-22T09:00:00+02:00', 10),
      responded('2026-12-22T10:00:00+02:00', 30),
      responded('2026-12-23T10:00:00+02:00', 50),
    ]
    const report = leadWeeklyReport(leads, { now: NOW })
    expect(report.medianDeltaMs).toBe(-30 * 60_000)
  })

  it('reports input bound/truncation honestly', () => {
    const report = leadWeeklyReport([], { now: NOW, inputMayBeTruncated: true })
    expect(report.inputLeads).toBe(0)
    expect(report.inputMayBeTruncated).toBe(true)
  })
})
