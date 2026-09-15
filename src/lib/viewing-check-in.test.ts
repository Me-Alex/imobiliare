import { describe, expect, it } from 'vitest'
import { getViewingCheckInAvailability } from './viewing-guidance'

describe('appointment check-in window', () => {
  const viewing = { checkInOpensAt: '2026-09-15T09:30:00Z', noShowEligibleAt: '2026-09-15T11:15:00Z' }
  it.each([
    ['2026-09-15T09:29:59.999Z', false],
    ['2026-09-15T09:30:00Z', true],
    ['2026-09-15T10:00:00Z', true],
    ['2026-09-15T11:15:00Z', true],
    ['2026-09-15T11:15:00.001Z', false],
  ])('matches the server boundary at %s', (instant, available) => {
    expect(getViewingCheckInAvailability(viewing, Date.parse(instant)).available).toBe(available)
  })
  it.each([{}, { checkInOpensAt: 'invalid', noShowEligibleAt: viewing.noShowEligibleAt }, { checkInOpensAt: viewing.noShowEligibleAt, noShowEligibleAt: viewing.checkInOpensAt }])('does not invent a missing or invalid time window', input => {
    expect(getViewingCheckInAvailability(input, Date.parse('2026-09-15T10:00:00Z')).available).toBe(false)
  })
})
