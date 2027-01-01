import { describe, expect, it } from 'vitest'
import { buildViewingDayPlan, type ViewingDayInput } from './viewing-day-planner'
import {
  extractItinerarySnapshot,
  generateItineraryToken,
  hashItineraryToken,
  isItineraryShareMissingError,
  isItineraryTokenFormat,
  itineraryShareState,
  parseItinerarySnapshot,
} from './viewing-itinerary-share'

function viewing(overrides: Partial<ViewingDayInput> = {}): ViewingDayInput {
  return {
    id: 'v1', propertyTitle: 'Apartament A', date: '2027-01-05',
    startTime: '10:00', endTime: '11:00', status: 'confirmed',
    staffName: 'Agent Unu', propertyAddress: 'Str. Exemplu 1',
    propertyZone: 'Floreasca', propertyCity: 'București',
    ...overrides,
  }
}

describe('viewing itinerary share (Phase 114)', () => {
  it('snapshot carries stops without any contact/note fields', () => {
    const plan = buildViewingDayPlan([
      viewing(),
      viewing({ id: 'v2', propertyTitle: 'Apartament B', startTime: '12:00', endTime: '13:00', status: 'pending', propertyAddress: null }),
    ])
    const confirmedOnly = extractItinerarySnapshot(plan, { now: new Date('2027-01-01T00:00:00Z') })
    expect(confirmedOnly.stops).toHaveLength(1)
    expect(confirmedOnly.stops[0]).toMatchObject({
      propertyTitle: 'Apartament A', location: 'Str. Exemplu 1, Floreasca, București',
      staffName: 'Agent Unu', status: 'confirmed',
    })
    expect(Object.keys(confirmedOnly.stops[0]!).sort()).toEqual(
      ['date', 'endTime', 'location', 'propertyTitle', 'staffName', 'startTime', 'status'],
    )
    const withPending = extractItinerarySnapshot(plan, { includePending: true })
    expect(withPending.stops).toHaveLength(2)
    expect(withPending.stops[1]).toMatchObject({ status: 'pending', location: null })
  })

  it('parse drops malformed stops and rejects empty snapshots', () => {
    expect(parseItinerarySnapshot(null)).toBeNull()
    expect(parseItinerarySnapshot({ stops: [{ date: 'x' }] })).toBeNull()
    const parsed = parseItinerarySnapshot({
      createdAt: '2027-01-01T00:00:00Z',
      stops: [
        { date: '2027-01-05', startTime: '10:00', endTime: '11:00', propertyTitle: 'A', location: 42, staffName: null, status: 'weird', phone: '07' },
        { date: 'bad', startTime: '10:00', endTime: '11:00', propertyTitle: 'B' },
      ],
    })
    expect(parsed?.stops).toHaveLength(1)
    expect(parsed?.stops[0]).toMatchObject({ location: null, status: 'confirmed' })
    expect(parsed?.stops[0]).not.toHaveProperty('phone')
  })

  it('token format + hash are stable and hash-only', async () => {
    const token = generateItineraryToken(() => new Uint8Array(32).fill(7))
    expect(isItineraryTokenFormat(token)).toBe(true)
    expect(isItineraryTokenFormat('hqs_itin_short')).toBe(false)
    const hash = await hashItineraryToken(token)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toContain(token)
  })

  it('share state: revoked beats expired beats active', () => {
    const base = { id: 's1', createdAt: '', stopCount: 1 }
    const now = new Date('2027-01-10T00:00:00Z')
    expect(itineraryShareState({ ...base, expiresAt: '2027-01-12T00:00:00Z', revokedAt: null }, now)).toBe('active')
    expect(itineraryShareState({ ...base, expiresAt: '2027-01-09T00:00:00Z', revokedAt: null }, now)).toBe('expired')
    expect(itineraryShareState({ ...base, expiresAt: '2027-01-12T00:00:00Z', revokedAt: '2027-01-10T00:00:00Z' }, now)).toBe('revoked')
  })

  it('missing-table errors are recognised for pre-migration grace', () => {
    expect(isItineraryShareMissingError({ code: '42P01', message: 'relation does not exist' })).toBe(true)
    expect(isItineraryShareMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
  })
})
