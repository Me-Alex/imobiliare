import { describe, expect, it } from 'vitest'
import {
  assessFreshness,
  FRESHNESS_EXPIRED_DAYS,
  FRESHNESS_STALE_DAYS,
  isFreshnessSchemaMissingError,
} from './listing-freshness'

const NOW = new Date('2026-12-31T12:00:00Z')
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString()

describe('listing freshness (Phase 81)', () => {
  it('recent confirmation is confirmed, with the basis named', () => {
    const result = assessFreshness({ lastConfirmedAt: daysAgo(3), createdAt: daysAgo(200) }, NOW)
    expect(result.state).toBe('confirmed')
    expect(result.basis).toBe('confirmed')
    expect(result.confirmedRecently).toBe(true)
    expect(result.excludedFromMedians).toBe(false)
    expect(result.label).toContain('confirmată')
  })

  it('unconfirmed recent listing is recent, never claimed confirmed', () => {
    const result = assessFreshness({ publishedAt: daysAgo(10), createdAt: daysAgo(12) }, NOW)
    expect(result.state).toBe('recent')
    expect(result.basis).toBe('published')
    expect(result.confirmedRecently).toBe(false)
    expect(result.detail).toContain('nu există încă o confirmare explicită')
  })

  it('stale after the data-quality-aligned window, expired after the longer one', () => {
    expect(assessFreshness({ updatedAt: daysAgo(FRESHNESS_STALE_DAYS) }, NOW).state).toBe('recent')
    const stale = assessFreshness({ updatedAt: daysAgo(FRESHNESS_STALE_DAYS + 1) }, NOW)
    expect(stale.state).toBe('stale')
    expect(stale.excludedFromMedians).toBe(false)
    expect(stale.label).toContain('neconfirmată recent')
    const expired = assessFreshness({ lastConfirmedAt: daysAgo(FRESHNESS_EXPIRED_DAYS + 1) }, NOW)
    expect(expired.state).toBe('expired')
    expect(expired.excludedFromMedians).toBe(true)
    expect(expired.detail).toContain('exclus din medianele de zonă')
  })

  it('falls back through published/updated/created and names each basis', () => {
    expect(assessFreshness({ updatedAt: daysAgo(1), createdAt: daysAgo(90) }, NOW).basis).toBe('updated')
    expect(assessFreshness({ createdAt: daysAgo(1) }, NOW).basis).toBe('created')
    // An invalid confirmation date is skipped, not treated as fresh.
    expect(assessFreshness({ lastConfirmedAt: 'nu-i-dată', createdAt: daysAgo(1) }, NOW).basis).toBe('created')
  })

  it('demo and unknown dates make no freshness claim', () => {
    const demo = assessFreshness({ isDemo: true, lastConfirmedAt: daysAgo(0) }, NOW)
    expect(demo.state).toBe('demo')
    expect(demo.confirmedRecently).toBe(false)
    const unknown = assessFreshness({}, NOW)
    expect(unknown.state).toBe('unknown')
    expect(unknown.ageDays).toBeNull()
    expect(unknown.excludedFromMedians).toBe(false)
  })

  it('classifies only freshness-column-missing errors as pre-migration', () => {
    expect(isFreshnessSchemaMissingError({ code: '42703', message: 'column last_confirmed_at does not exist' })).toBe(true)
    expect(isFreshnessSchemaMissingError({ message: 'Could not find the last_confirmed_at column in the schema cache' })).toBe(true)
    expect(isFreshnessSchemaMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isFreshnessSchemaMissingError(null)).toBe(false)
  })
})
