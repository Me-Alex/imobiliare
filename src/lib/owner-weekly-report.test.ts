import { describe, expect, it } from 'vitest'
import {
  buildOwnerWeeklyReport,
  ownerWeeklyReportMailto,
  ownerWeeklyReportText,
  type OwnerWeeklyPriceContext,
} from './owner-weekly-report'
import { aggregateListingFeedback } from './viewing-feedback'
import type { PropertyMetric } from './transaction-workspace-core'

const NOW = new Date('2026-12-31T10:00:00Z') // window 12-25..12-31, prev 12-18..12-24

function metric(date: string, views: number, inquiries = 0): PropertyMetric {
  return { property_id: 'p1', metric_date: date, views, favorites: 1, inquiries, viewings: 0 }
}

const price: OwnerWeeklyPriceContext = {
  propertyPricePerSqm: 2200, marketMedian: 2000, differencePercent: 10,
  comparableCount: 9, hasComparison: true, position: 'above-quartiles',
  suggestedRange: { min: 90000, max: 110000 },
}

function report(overrides: Partial<Parameters<typeof buildOwnerWeeklyReport>[0]> = {}) {
  return buildOwnerWeeklyReport({
    propertyId: 'p1', propertyTitle: 'Apartament Test', currency: 'EUR',
    metrics: [metric('2026-12-20', 10, 1), metric('2026-12-26', 30, 2), metric('2026-12-31', 5, 1),
      { ...metric('2026-12-31', 999), property_id: 'other' }],
    appointments: [
      { property_id: 'p1', status: 'COMPLETED', start_at: '2026-12-27T10:00:00Z' },
      { property_id: 'p1', status: 'NO_SHOW', start_at: '2026-12-28T10:00:00Z' },
      { property_id: 'p1', status: 'CONFIRMED', start_at: '2027-01-03T10:00:00Z' },
      { property_id: 'p1', status: 'PENDING', start_at: '2027-01-05T10:00:00Z' },
      { property_id: 'p1', status: 'CONFIRMED', start_at: '2027-02-01T10:00:00Z' },
    ],
    feedback: aggregateListingFeedback([
      { property_id: 'p1', status: 'COMPLETED', rating: 4, would_proceed: true },
    ], 'p1'),
    price, now: NOW, ...overrides,
  })
}

describe('owner weekly report (Phase 113)', () => {
  it('windows last 7 vs previous 7 days, scoped to the property', () => {
    const r = report()
    expect(r.windowStart).toBe('2026-12-25')
    expect(r.windowEnd).toBe('2026-12-31')
    expect(r.previousStart).toBe('2026-12-18')
    expect(r.current.views).toBe(35)
    expect(r.previous.views).toBe(10)
    expect(r.current.inquiries).toBe(3)
    expect(r.viewingsHeld).toBe(1)
    expect(r.viewingsNoShow).toBe(1)
    expect(r.upcomingConfirmed).toBe(1)
    expect(r.upcomingPending).toBe(1)
  })

  it('flags partial recording instead of proving pre-recording zeros', () => {
    const r = report()
    expect(r.earliestRecordedDate).toBe('2026-12-20')
    expect(r.recordingPartial).toBe(true)
    expect(ownerWeeklyReportText(r)).toContain('nu sunt zero dovedit')
    const full = report({ metrics: [metric('2026-12-01', 1), metric('2026-12-31', 2)] })
    expect(full.recordingPartial).toBe(false)
  })

  it('text carries n= for feedback and price, hides detail below floor', () => {
    const text = ownerWeeklyReportText(report())
    expect(text).toContain('n=1 răspunsuri')
    expect(text).toContain('rămâne ascuns sub n≥3')
    expect(text).toContain('(n=9 anunțuri publicate similare)')
    expect(text).toContain('nu îl trimite automat')
  })

  it('insufficient price context invents no reference', () => {
    const r = report({ price: { ...price, hasComparison: false, marketMedian: null, comparableCount: 2, suggestedRange: null } })
    const text = ownerWeeklyReportText(r)
    expect(text).toContain('date insuficiente — n=2')
    expect(text).not.toContain('mediana comparabilelor')
  })

  it('mailto only to a valid own address, body is the report', () => {
    const href = ownerWeeklyReportMailto(report(), 'owner@example.ro')
    expect(href).toContain('mailto:owner%40example.ro')
    expect(decodeURIComponent(href ?? '')).toContain('Raport săptămânal')
    expect(ownerWeeklyReportMailto(report(), 'not-an-email')).toBeNull()
  })
})
