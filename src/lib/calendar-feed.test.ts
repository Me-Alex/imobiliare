import { describe, expect, it } from 'vitest'

import {
  buildCalendarFeedIcs,
  calendarFeedPath,
  generateCalendarFeedToken,
  hashCalendarFeedToken,
  isCalendarFeedTokenFormat,
  type CalendarFeedEvent,
} from './calendar-feed'

describe('calendar feed token', () => {
  it('generates a prefixed 32-byte base64url token', () => {
    const token = generateCalendarFeedToken((length) => new Uint8Array(length).fill(7))
    expect(isCalendarFeedTokenFormat(token)).toBe(true)
    expect(token.startsWith('hqs_cal_')).toBe(true)
    expect(token).toHaveLength('hqs_cal_'.length + 43)
    expect(calendarFeedPath(token)).toBe(`/api/calendar-feed/${token}`)
  })

  it('rejects malformed tokens and short randomness', () => {
    expect(isCalendarFeedTokenFormat('hqs_cal_short')).toBe(false)
    expect(isCalendarFeedTokenFormat('')).toBe(false)
    expect(isCalendarFeedTokenFormat(`hqs_cal_${'a'.repeat(42)}!`)).toBe(false)
    expect(() => generateCalendarFeedToken(() => new Uint8Array(8))).toThrow()
  })

  it('hashes to stable sha256 hex, distinct per token', async () => {
    const a = generateCalendarFeedToken((length) => new Uint8Array(length).fill(1))
    const b = generateCalendarFeedToken((length) => new Uint8Array(length).fill(2))
    const hashA = await hashCalendarFeedToken(a)
    expect(hashA).toMatch(/^[0-9a-f]{64}$/)
    expect(await hashCalendarFeedToken(a)).toBe(hashA)
    expect(await hashCalendarFeedToken(b)).not.toBe(hashA)
    expect(hashA).not.toContain(a)
  })
})

describe('buildCalendarFeedIcs', () => {
  const now = new Date('2026-12-30T10:00:00Z')
  const events: CalendarFeedEvent[] = [
    {
      id: 'appt-1', propertyTitle: 'Apartament, Aviatorilor',
      startAt: '2027-01-15T08:00:00Z', endAt: '2027-01-15T09:00:00Z',
      status: 'CONFIRMED', location: 'Str. Exemplu 1, Aviatorilor, București',
      updatedAt: '2026-12-29T10:00:00Z',
    },
    {
      id: 'appt-2', propertyTitle: 'Garsonieră Titan',
      startAt: '2027-07-15T07:00:00Z', endAt: '2027-07-15T08:00:00Z',
      status: 'PENDING', location: null, updatedAt: null,
    },
    {
      id: 'appt-3', propertyTitle: 'Anulată',
      startAt: '2027-01-16T08:00:00Z', endAt: '2027-01-16T09:00:00Z',
      status: 'CANCELLED', location: null, updatedAt: null,
    },
    {
      id: 'appt-4', propertyTitle: 'Interval invalid',
      startAt: '2027-01-17T09:00:00Z', endAt: '2027-01-17T09:00:00Z',
      status: 'CONFIRMED', location: null, updatedAt: null,
    },
  ]

  it('emits Bucharest wall times, tentative pending, escaped text', () => {
    const { ics, included, excluded } = buildCalendarFeedIcs(events, {
      agentName: 'Agent Real', now,
    })
    expect(included).toBe(2)
    expect(excluded).toBe(2)
    expect(ics).toContain('TZID:Europe/Bucharest')
    // Winter: 08:00Z = 10:00 EET. Summer: 07:00Z = 10:00 EEST.
    expect(ics).toContain('DTSTART;TZID=Europe/Bucharest:20270115T100000')
    expect(ics).toContain('DTSTART;TZID=Europe/Bucharest:20270715T100000')
    expect(ics).toContain('SUMMARY:Vizionare: Apartament\\, Aviatorilor')
    expect(ics).toContain('STATUS:CONFIRMED')
    expect(ics).toContain('STATUS:TENTATIVE')
    expect(ics).toContain('(în așteptare)')
    expect(ics).toContain('LOCATION:Str. Exemplu 1\\, Aviatorilor\\, București')
    expect(ics).toContain('X-WR-CALNAME:Vizionări HQS — Agent Real')
    expect(ics).not.toContain('Anulată')
    expect(ics.endsWith('\r\n')).toBe(true)
  })

  it('VALARM one day + one hour before, with subscribed-calendar caveat (Phase 64)', () => {
    const { ics } = buildCalendarFeedIcs(events, { agentName: 'Agent Real', now })
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(4) // 2 included x 2 alarms
    expect(ics).toContain('TRIGGER:-P1D')
    expect(ics).toContain('TRIGGER:-PT1H')
    const unfolded = ics.replace(/\r\n /g, '')
    expect(unfolded).toContain('HQS nu trimite mementouri automate')
    expect(unfolded).toContain('calendare abonate')
  })

  it('omits LOCATION when no address is recorded', () => {
    const { ics } = buildCalendarFeedIcs([events[1]!], { agentName: 'Agent Real', now })
    expect(ics).not.toContain('LOCATION:')
  })

  it('empty schedule is an empty calendar, not invented events', () => {
    const { ics, included, excluded } = buildCalendarFeedIcs([], {
      agentName: 'Agent Real', now,
    })
    expect(included).toBe(0)
    expect(excluded).toBe(0)
    expect(ics).not.toContain('BEGIN:VEVENT')
  })
})
