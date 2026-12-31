import { describe, expect, it } from 'vitest'
import {
  FUNNEL_EVENTS,
  funnelConsentGranted,
  funnelConversionLabel,
  funnelDayBucket,
  parseFunnelEvent,
  summarizeFunnel,
} from './funnel-analytics'
import {
  readFunnelSummary,
  recordFunnelEvent,
  resetFunnelProvisioningForTests,
  type FunnelD1,
} from './funnel-store'

describe('funnel allowlist + PII guard (Phase 87)', () => {
  it('accepts exactly the five allowlisted events, alone', () => {
    for (const event of FUNNEL_EVENTS) expect(parseFunnelEvent({ event })).toBe(event)
  })

  it('rejects unknown events and non-objects', () => {
    for (const body of [{ event: 'page_view' }, { event: '' }, { event: 42 }, {}, null, 'x', []]) {
      expect(parseFunnelEvent(body)).toBeNull()
    }
  })

  it('rejects any extra key, especially PII/identifiers', () => {
    for (const extra of [
      { email: 'a@example.com' }, { phone: '0700' }, { userId: 'u1' },
      { propertyId: 'p1' }, { query: 'garsoniera' }, { url: '/proprietati' },
      { sessionId: 's' }, { name: 'Ana' }, { anything: 1 },
    ]) {
      expect(parseFunnelEvent({ event: 'listing_viewed', ...extra })).toBeNull()
    }
  })

  it('consent: only explicit "all" enables statistics', () => {
    expect(funnelConsentGranted('all')).toBe(true)
    expect(funnelConsentGranted('necessary')).toBe(false)
    expect(funnelConsentGranted(null)).toBe(false)
    expect(funnelConsentGranted(undefined)).toBe(false)
    expect(funnelConsentGranted('')).toBe(false)
  })

  it('day bucket is date-only', () => {
    expect(funnelDayBucket(Date.UTC(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })
})

describe('funnel summary denominators', () => {
  it('states denominators; zero denominator is undefined, not 0%', () => {
    const steps = summarizeFunnel({
      search_performed: 100, listing_viewed: 40, contact_started: 0,
      viewing_requested: 5, offer_submitted: 1,
    })
    expect(steps[1]!).toMatchObject({ count: 40, conversionFromPrevious: 0.4, previousCount: 100 })
    expect(steps[3]!.conversionFromPrevious).toBeNull() // denominator 0
    expect(steps[3]!.conversionFromFirst).toBe(0.05)
    expect(funnelConversionLabel(steps[1]!)).toContain('numitor n=100')
    expect(funnelConversionLabel(steps[3]!)).toContain('numitor 0')
  })

  it('null counts stay unknown, never fabricated zeros', () => {
    const steps = summarizeFunnel({})
    expect(steps.every((s) => s.count === null)).toBe(true)
    expect(funnelConversionLabel(steps[0]!)).toContain('necunoscut')
  })

  it('does not clamp >100% (shared-link entries are real)', () => {
    const steps = summarizeFunnel({ search_performed: 10, listing_viewed: 25 })
    expect(steps[1]!.conversionFromPrevious).toBe(2.5)
  })
})

describe('funnel D1 store', () => {
  function fakeD1(rows: { event: string; total: number }[] = []) {
    const calls: { sql: string; binds: unknown[] }[] = []
    const d1: FunnelD1 = {
      prepare(sql: string) {
        return {
          bind(...binds: unknown[]) {
            calls.push({ sql, binds })
            return {
              first: async <T = Record<string, unknown>>() => null as T | null,
              all: async <T = Record<string, unknown>>() => ({ results: rows as T[] }),
              run: async () => ({}),
            }
          },
          run: async () => { calls.push({ sql, binds: [] }); return {} },
        }
      },
    }
    return { d1, calls }
  }

  it('records an aggregate (day,event) counter only', async () => {
    resetFunnelProvisioningForTests()
    const { d1, calls } = fakeD1()
    const stored = await recordFunnelEvent('listing_viewed', { d1, now: Date.UTC(2026, 11, 31) })
    expect(stored).toBe('d1')
    const insert = calls.find((c) => c.sql.includes('INSERT INTO FunnelDailyCount'))
    expect(insert?.binds).toEqual(['2026-12-31', 'listing_viewed'])
    expect(JSON.stringify(calls)).not.toMatch(/email|user|session/i)
  })

  it('log-only without D1; summary counts null, not zero', async () => {
    expect(await recordFunnelEvent('search_performed', { d1: null })).toBe('log-only')
    const summary = await readFunnelSummary({ d1: null })
    expect(summary.state).toBe('log-only')
    expect(Object.values(summary.counts).every((c) => c === null)).toBe(true)
  })

  it('summary fills missing events with real stored zero only in D1 state', async () => {
    resetFunnelProvisioningForTests()
    const { d1 } = fakeD1([{ event: 'search_performed', total: 7 }, { event: 'bogus', total: 99 }])
    const summary = await readFunnelSummary({ d1, now: Date.UTC(2026, 11, 31) })
    expect(summary.state).toBe('d1')
    expect(summary.counts.search_performed).toBe(7)
    expect(summary.counts.offer_submitted).toBe(0)
  })
})
