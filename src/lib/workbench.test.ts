import { describe, expect, it } from 'vitest'
import {
  assessStaleListing,
  buildStaleQueue,
  formatWaiting,
  leadSla,
  sortLeadsBySla,
  summarizeFeedback,
  summarizeLeadSla,
  sumListingActivity,
  trustCompleteness,
} from './workbench'
import type { CrmLead, WorkspaceProperty } from './transaction-workspace'

const NOW = new Date('2026-12-28T12:00:00Z')

function property(overrides: Partial<WorkspaceProperty> = {}): WorkspaceProperty {
  return {
    id: 'p1',
    title: 'Apartament Centru',
    status: 'PUBLISHED',
    zone: 'Centru',
    city: 'București',
    price: 120000,
    currency: 'EUR',
    area_sqm: 60,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-05T00:00:00Z',
    ...overrides,
  }
}

describe('stale listings', () => {
  it('flags published listings older than 30 days with no demand signals', () => {
    const result = assessStaleListing(property(), sumListingActivity([]), NOW)
    expect(result.isStale).toBe(true)
    expect(result.daysOnMarket).toBe(88)
    expect(result.reasons.join(' ')).toContain('fără cereri sau vizionări')
    expect(result.reasons.join(' ')).toContain('nu a fost actualizat')
  })

  it('does not flag fresh, draft, or in-demand listings', () => {
    const quiet = sumListingActivity([])
    expect(assessStaleListing(property({ created_at: '2026-12-20T00:00:00Z' }), quiet, NOW).isStale).toBe(false)
    expect(assessStaleListing(property({ status: 'DRAFT' }), quiet, NOW).isStale).toBe(false)
    const demand = sumListingActivity([
      { property_id: 'p1', metric_date: '2026-12-20', views: 10, favorites: 1, inquiries: 1, viewings: 0 },
    ])
    expect(assessStaleListing(property(), demand, NOW).isStale).toBe(false)
  })

  it('does not age listings without a creation date', () => {
    const result = assessStaleListing(property({ created_at: null }), sumListingActivity([]), NOW)
    expect(result.isStale).toBe(false)
    expect(result.daysOnMarket).toBeNull()
  })

  it('orders the queue by severity, unseen listings first', () => {
    const seen = property({ id: 'seen', created_at: '2026-09-01T00:00:00Z' })
    const unseen = property({ id: 'unseen', created_at: '2026-11-01T00:00:00Z' })
    const metrics = [
      { property_id: 'seen', metric_date: '2026-12-01', views: 40, favorites: 0, inquiries: 0, viewings: 0 },
    ]
    const queue = buildStaleQueue([seen, unseen], metrics, NOW)
    // seen: 118 days x1; unseen: 57 days x2 = 114 -> seen still first.
    expect(queue.map((item) => item.property.id)).toEqual(['seen', 'unseen'])
    expect(queue[0]?.activity.views).toBe(40)
  })

  it('notes a recent recorded price cut that still produced no demand', () => {
    const cut = assessStaleListing(
      property({
        price: 115000,
        price_last_change_at: '2026-12-20T12:00:00Z',
        previous_price: 120000,
        previous_currency: 'EUR',
        price_change_percent: -4.17,
      }),
      sumListingActivity([]),
      NOW,
    )
    expect(cut.reasons.join(' ')).toContain('preț redus acum 8 zile cu 4,2%')

    const oldCut = assessStaleListing(
      property({
        price_last_change_at: '2026-10-20T12:00:00Z',
        previous_price: 120000,
        price_change_percent: -4.17,
      }),
      sumListingActivity([]),
      NOW,
    )
    expect(oldCut.reasons.join(' ')).not.toContain('preț redus')
  })
})

describe('viewing feedback summary', () => {
  it('aggregates structured fields and keeps comments verbatim', () => {
    const summary = summarizeFeedback([
      { rating: 5, feedback: 'Luminos, dar zgomotos.', would_proceed: true, start_at: '2026-12-20T10:00:00Z' },
      { rating: 3, feedback: 'Baia cere renovare.', would_proceed: false, start_at: '2026-12-22T10:00:00Z' },
      { rating: null, feedback: null, would_proceed: null },
      { rating: 4, feedback: '  ', would_proceed: null, start_at: '2026-12-21T10:00:00Z' },
    ])
    expect(summary.responses).toBe(3)
    expect(summary.ratedCount).toBe(3)
    expect(summary.averageRating).toBe(4)
    expect(summary.wouldProceed).toBe(1)
    expect(summary.wouldNotProceed).toBe(1)
    expect(summary.undecided).toBe(1)
    expect(summary.comments.map((comment) => comment.text)).toEqual([
      'Baia cere renovare.',
      'Luminos, dar zgomotos.',
    ])
  })

  it('reports an honest empty summary', () => {
    expect(summarizeFeedback([])).toMatchObject({ responses: 0, averageRating: null, comments: [] })
  })
})

function lead(overrides: Partial<CrmLead> = {}): CrmLead {
  return {
    id: 'l1',
    name: 'Client',
    status: 'NEW',
    score: 50,
    created_at: '2026-12-28T10:00:00Z',
    response_due_at: '2026-12-28T10:30:00Z',
    ...overrides,
  }
}

describe('lead SLA', () => {
  it('marks NEW leads past their stored target as overdue', () => {
    const sla = leadSla(lead(), NOW)
    expect(sla.awaitingFirstResponse).toBe(true)
    expect(sla.overdue).toBe(true)
    expect(sla.waitingMs).toBe(2 * 60 * 60 * 1000)
    expect(sla.overdueMs).toBe(90 * 60 * 1000)
  })

  it('falls back to created_at + 30 minutes for legacy rows without a target', () => {
    const sla = leadSla(lead({ response_due_at: null, created_at: '2026-12-28T11:45:00Z' }), NOW)
    expect(sla.dueAt).toBe('2026-12-28T12:15:00.000Z')
    expect(sla.overdue).toBe(false)
  })

  it('never counts worked or terminal leads as awaiting', () => {
    expect(leadSla(lead({ status: 'QUALIFIED' }), NOW).awaitingFirstResponse).toBe(false)
    expect(leadSla(lead({ status: 'LOST' }), NOW).overdue).toBe(false)
    expect(leadSla(lead({ first_response_at: '2026-12-28T10:10:00Z' }), NOW).awaitingFirstResponse).toBe(false)
  })

  it('sorts overdue longest first, then awaiting, then the rest', () => {
    const leads = [
      lead({ id: 'worked', status: 'QUALIFIED', created_at: '2026-12-28T11:00:00Z' }),
      lead({ id: 'waiting', created_at: '2026-12-28T11:50:00Z', response_due_at: '2026-12-28T12:20:00Z' }),
      lead({ id: 'overdue-short', created_at: '2026-12-28T11:00:00Z', response_due_at: '2026-12-28T11:30:00Z' }),
      lead({ id: 'overdue-long', created_at: '2026-12-27T09:00:00Z', response_due_at: '2026-12-27T09:30:00Z' }),
      lead({ id: 'closed', status: 'WON', created_at: '2026-12-28T11:55:00Z' }),
    ]
    expect(sortLeadsBySla(leads, NOW).map((item) => item.id)).toEqual([
      'overdue-long',
      'overdue-short',
      'waiting',
      'worked',
      'closed',
    ])
    expect(summarizeLeadSla(leads, NOW)).toMatchObject({ awaiting: 3, overdue: 2 })
  })

  it('formats waiting durations in Romanian units', () => {
    expect(formatWaiting(12 * 60000)).toBe('12 min')
    expect(formatWaiting(200 * 60000)).toBe('3 h 20 min')
    expect(formatWaiting(28 * 60 * 60000)).toBe('1 zi 4 h')
  })
})

describe('trust completeness', () => {
  it('counts declared items and names the missing ones', () => {
    const bare = trustCompleteness(property({ lat: null, lng: null }))
    expect(bare.total).toBe(8)
    // Only "Datele anunțului" is declared for a bare listing.
    expect(bare.complete).toBe(1)
    expect(bare.missingLabels).toContain('Comision de intermediere')
    const pinned = trustCompleteness(property({ lat: 44.43, lng: 26.1 }))
    expect(pinned.complete).toBe(2)
  })
})
