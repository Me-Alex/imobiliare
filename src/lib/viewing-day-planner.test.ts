import { describe, expect, it } from 'vitest'
import {
  buildViewingDayPlan,
  buildViewingIcs,
  bucharestToday,
  escapeIcsText,
  foldIcsLine,
  recordedLocation,
  type ViewingDayInput,
} from './viewing-day-planner'

const row = (patch: Partial<ViewingDayInput>): ViewingDayInput => ({
  id: 'v1', propertyTitle: 'Apartament A', date: '2027-01-15',
  startTime: '10:00', endTime: '11:00', status: 'confirmed', ...patch,
})

describe('buildViewingDayPlan', () => {
  it('groups by day, confirmed chronological, pending separate, others excluded', () => {
    const plan = buildViewingDayPlan([
      row({ id: 'b', startTime: '12:00', endTime: '13:00' }),
      row({ id: 'a' }),
      row({ id: 'p', status: 'pending', startTime: '09:00', endTime: '09:30' }),
      row({ id: 'c', status: 'cancelled' }),
      row({ id: 'd', status: 'completed', date: '2027-01-16' }),
      row({ id: 'e', status: 'checked_in', date: '2027-01-16', startTime: '08:00', endTime: '08:30' }),
    ])
    expect(plan.days.map((d) => d.date)).toEqual(['2027-01-15', '2027-01-16'])
    expect(plan.days[0]!.confirmed.map((e) => e.input.id)).toEqual(['a', 'b'])
    expect(plan.days[0]!.pending.map((e) => e.input.id)).toEqual(['p'])
    expect(plan.days[1]!.confirmed.map((e) => e.input.id)).toEqual(['e'])
    expect(plan.days[0]!.confirmed[1]!.gapFromPreviousMinutes).toBe(60)
  })

  it('flags overlaps, short gaps, invalid intervals, pending conflicts', () => {
    const plan = buildViewingDayPlan([
      row({ id: 'a' }),
      row({ id: 'b', startTime: '10:30', endTime: '11:30' }),
      row({ id: 'c', startTime: '11:45', endTime: '12:15' }),
      row({ id: 'bad', startTime: '14:00', endTime: '13:00' }),
      row({ id: 'p', status: 'pending', startTime: '10:15', endTime: '10:45' }),
    ])
    const day = plan.days[0]!
    expect(day.confirmed[1]!.flags).toContain('overlap-previous')
    expect(day.confirmed[1]!.gapFromPreviousMinutes).toBe(-30)
    expect(day.confirmed[2]!.flags).toContain('short-gap')
    expect(day.confirmed[3]!.flags).toContain('invalid-interval')
    expect(day.pending[0]!.flags).toContain('conflicts-with-confirmed')
  })

  it('straight-line legs + nearest-neighbour suggestion only with full coordinates', () => {
    const plan = buildViewingDayPlan([
      row({ id: 'a', propertyLat: 44.43, propertyLng: 26.10 }),
      row({ id: 'far', startTime: '12:00', endTime: '13:00', propertyLat: 44.50, propertyLng: 26.20 }),
      row({ id: 'near', startTime: '14:00', endTime: '15:00', propertyLat: 44.431, propertyLng: 26.101 }),
    ])
    const day = plan.days[0]!
    expect(day.confirmed[1]!.legFromPreviousKm).toBeGreaterThan(5)
    expect(day.suggestedRoute?.orderIds).toEqual(['a', 'near', 'far'])
    expect(day.suggestedRoute?.differsFromBooked).toBe(true)
    expect(day.suggestedRoute!.totalStraightLineKm).toBeLessThan(
      day.confirmed[1]!.legFromPreviousKm! + day.confirmed[2]!.legFromPreviousKm!,
    )

    const missing = buildViewingDayPlan([
      row({ id: 'a', propertyLat: 44.43, propertyLng: 26.10 }),
      row({ id: 'b', startTime: '12:00', endTime: '13:00', propertyLat: 0, propertyLng: 0 }),
    ])
    expect(missing.days[0]!.suggestedRoute).toBeNull()
    expect(missing.days[0]!.suggestedRouteUnavailableReason).toContain('Coordonate lipsă')
    expect(missing.days[0]!.confirmed[1]!.legFromPreviousKm).toBeNull()
    expect(missing.days[0]!.confirmed[1]!.flags).toContain('missing-coordinates')
  })

  it('drops invalid date/time and past rows with counts, never guesses', () => {
    const plan = buildViewingDayPlan([
      row({ id: 'x', date: '2027-02-30' }),
      row({ id: 'y', startTime: '25:00' }),
      row({ id: 'old', date: '2027-01-01' }),
      row({ id: 'ok' }),
    ], { fromDate: '2027-01-15' })
    expect(plan.invalid.map((i) => i.id)).toEqual(['x', 'y'])
    expect(plan.pastExcluded).toBe(1)
    expect(plan.days).toHaveLength(1)
  })

  it('bucharestToday uses Europe/Bucharest, not UTC', () => {
    // 22:30 UTC in winter = 00:30 next day in Bucharest (UTC+2).
    expect(bucharestToday(new Date('2027-01-15T22:30:00Z'))).toBe('2027-01-16')
  })
})

describe('buildViewingIcs', () => {
  const plan = buildViewingDayPlan([
    row({ id: 'a', propertyTitle: 'Apartament, etaj 2; bloc B', staffName: 'Agent Test',
      propertyAddress: 'Str. Exemplu 1', propertyZone: 'Floreasca', propertyCity: 'București' }),
    row({ id: 'b', startTime: '12:00', endTime: '13:00', propertyTitle: 'Fără adresă înregistrată' }),
    row({ id: 'p', status: 'pending', startTime: '15:00', endTime: '16:00' }),
    row({ id: 'bad', startTime: '18:00', endTime: '17:00' }),
  ])
  const now = new Date('2027-01-10T10:00:00Z')

  it('emits VTIMEZONE Europe/Bucharest, TZID times, CRLF, escaped text', () => {
    const ics = buildViewingIcs(plan, { now })
    expect(ics).toContain('TZID:Europe/Bucharest')
    expect(ics).toContain('DTSTART;TZID=Europe/Bucharest:20270115T100000')
    expect(ics).toContain('DTEND;TZID=Europe/Bucharest:20270115T110000')
    expect(ics).toContain('DTSTAMP:20270110T100000Z')
    expect(ics).toContain('SUMMARY:Vizionare: Apartament\\, etaj 2\\; bloc B')
    expect(ics).toContain('LOCATION:Str. Exemplu 1\\, Floreasca\\, București')
    expect(ics).toContain('\r\n')
    expect(ics.endsWith('\r\n')).toBe(true)
  })

  it('no invented location/contact; pending excluded by default, tentative on request; invalid excluded', () => {
    const ics = buildViewingIcs(plan, { now })
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2)
    expect(ics.match(/LOCATION:/g)).toHaveLength(1)
    expect(ics).not.toContain('@example')
    expect(ics).not.toContain('viewing-bad@')
    const withPending = buildViewingIcs(plan, { now, includePending: true })
    expect(withPending.match(/BEGIN:VEVENT/g)).toHaveLength(3)
    expect(withPending).toContain('STATUS:TENTATIVE')
    expect(withPending).toContain('(în așteptare)')
  })

  it('VALARM one day + one hour before, calendar app does the reminding (Phase 64)', () => {
    const ics = buildViewingIcs(plan, { now })
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(4) // 2 events x 2 alarms
    expect(ics).toContain('TRIGGER:-P1D')
    expect(ics).toContain('TRIGGER:-PT1H')
    expect(ics.replace(/\r\n /g, '')).toContain('HQS nu trimite mementouri automate')
    expect(ics.replace(/\r\n /g, '')).toContain('aplicația ta de calendar')
  })

  it('escape + fold keep lines within 75 octets', () => {
    expect(escapeIcsText('a\\b;c,d\ne')).toBe('a\\\\b\\;c\\,d\\ne')
    const folded = foldIcsLine(`SUMMARY:${'ă'.repeat(80)}`)
    for (const line of folded.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    }
    expect(folded.replaceAll('\r\n ', '')).toBe(`SUMMARY:${'ă'.repeat(80)}`)
  })

  it('recordedLocation needs a recorded address', () => {
    expect(recordedLocation(row({ propertyZone: 'Floreasca' }))).toBeNull()
    expect(recordedLocation(row({ propertyAddress: ' Str. X 2 ' }))).toBe('Str. X 2')
  })
})
