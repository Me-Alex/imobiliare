import { describe, expect, it } from 'vitest'
import {
  buildViewingReminderIcs,
  buildViewingReminders,
  formatMinutesRo,
  VIEWING_REMINDERS_HONESTY,
  viewingReminderWhenLabel,
} from './viewing-reminders'
import type { ViewingDayInput } from './viewing-day-planner'

const row = (patch: Partial<ViewingDayInput>): ViewingDayInput => ({
  id: 'v1', propertyTitle: 'Apartament A', date: '2027-01-15',
  startTime: '10:00', endTime: '11:00', status: 'confirmed', ...patch,
})

// 2027-01-15 08:00 Bucharest (EET, UTC+2) = 06:00Z.
const now = new Date('2027-01-15T06:00:00Z')

describe('buildViewingReminders', () => {
  it('buckets soon/today/tomorrow/coming-days, pending labelled, chronological', () => {
    const result = buildViewingReminders([
      row({ id: 'week', date: '2027-01-20', startTime: '10:00', endTime: '11:00' }),
      row({ id: 'tomorrow', date: '2027-01-16', startTime: '10:00', endTime: '11:00' }),
      row({ id: 'today', startTime: '18:00', endTime: '19:00' }),
      row({ id: 'soon', startTime: '09:30', endTime: '10:00' }),
      row({ id: 'pending-soon', status: 'pending', startTime: '09:30', endTime: '10:00' }),
    ], { now })
    expect(result.reminders.map((r) => r.input.id)).toEqual(
      ['soon', 'pending-soon', 'today', 'tomorrow', 'week'],
    )
    expect(result.reminders.map((r) => r.bucket)).toEqual(
      ['starting-soon', 'starting-soon', 'today', 'tomorrow', 'coming-days'],
    )
    expect(result.reminders[0]!.startsInMinutes).toBe(90)
    expect(result.reminders[1]!.status).toBe('pending')
    expect(result.computedAt).toBe(now.toISOString())
    expect(result.horizonDays).toBe(7)
  })

  it('in-progress confirmed and checked-in stay, with honest labels', () => {
    const result = buildViewingReminders([
      row({ id: 'live', startTime: '07:30', endTime: '08:30' }),
      row({ id: 'checked', status: 'checked_in', startTime: '07:00', endTime: '09:00' }),
    ], { now })
    expect(result.reminders.map((r) => r.bucket)).toEqual(['in-progress', 'in-progress'])
    const live = result.reminders.find((r) => r.input.id === 'live')!
    expect(viewingReminderWhenLabel(live)).toContain('a început acum 30 min')
    expect(viewingReminderWhenLabel(live)).not.toContain('prezență confirmată')
    const checked = result.reminders.find((r) => r.input.id === 'checked')!
    expect(viewingReminderWhenLabel(checked)).toContain('prezență confirmată')
  })

  it('cancelled/closed/past/invalid/beyond-horizon excluded and counted, never shown', () => {
    const result = buildViewingReminders([
      row({ id: 'ok' }),
      row({ id: 'c1', status: 'cancelled' }),
      row({ id: 'c2', status: 'cancelled_by_agent' }),
      row({ id: 'done', status: 'completed' }),
      row({ id: 'noshow', status: 'no_show' }),
      row({ id: 'weird', status: 'something_else' }),
      row({ id: 'past', startTime: '06:00', endTime: '07:00' }),
      row({ id: 'bad-interval', startTime: '12:00', endTime: '12:00' }),
      row({ id: 'bad-date', date: '2027-02-30' }),
      row({ id: 'far', date: '2027-01-25' }),
    ], { now })
    expect(result.reminders.map((r) => r.input.id)).toEqual(['ok'])
    expect(result.excluded).toEqual({
      cancelled: 2, closedOrOther: 3, past: 1, invalid: 2, beyondHorizon: 1,
    })
  })

  it('DST: summer offset and spring-forward gap handled, not guessed', () => {
    // 2027-07-15 08:00 Bucharest (EEST, UTC+3) = 05:00Z; viewing 10:00 local.
    const summer = buildViewingReminders(
      [row({ id: 's', date: '2027-07-15', startTime: '10:00', endTime: '11:00' })],
      { now: new Date('2027-07-15T05:00:00Z') },
    )
    expect(summer.reminders[0]!.startsInMinutes).toBe(120)
    expect(summer.reminders[0]!.bucket).toBe('starting-soon')
    // 2027-03-28 03:30 Bucharest does not exist (clocks jump 03:00→04:00).
    const gap = buildViewingReminders(
      [row({ id: 'gap', date: '2027-03-28', startTime: '03:30', endTime: '04:30' })],
      { now: new Date('2027-03-27T10:00:00Z') },
    )
    expect(gap.reminders).toHaveLength(0)
    expect(gap.excluded.invalid).toBe(1)
    // Across the spring transition, elapsed minutes are real elapsed time:
    // Sat 2027-03-27 12:00 EET to Sun 12:00 EEST is 23 h, not 24 h.
    const across = buildViewingReminders(
      [row({ id: 'dst', date: '2027-03-28', startTime: '12:00', endTime: '13:00' })],
      { now: new Date('2027-03-27T10:00:00Z') }, // 12:00 EET
    )
    expect(across.reminders[0]!.startsInMinutes).toBe(23 * 60)
  })

  it('location only when recorded; honesty copy denies a scheduler', () => {
    const result = buildViewingReminders([
      row({ id: 'a', propertyAddress: 'Str. Exemplu 1', propertyCity: 'București' }),
      row({ id: 'b', startTime: '12:00', endTime: '13:00', propertyZone: 'Floreasca' }),
    ], { now })
    expect(result.reminders[0]!.location).toBe('Str. Exemplu 1, București')
    expect(result.reminders[1]!.location).toBeNull()
    expect(VIEWING_REMINDERS_HONESTY).toContain('nu are un programator de mementouri')
    expect(VIEWING_REMINDERS_HONESTY).toContain('aplicația de calendar')
  })

  it('formatMinutesRo', () => {
    expect(formatMinutesRo(45)).toBe('45 min')
    expect(formatMinutesRo(60)).toBe('1 h')
    expect(formatMinutesRo(200)).toBe('3 h 20 min')
    expect(formatMinutesRo(1440)).toBe('1 zi')
    expect(formatMinutesRo(1500)).toBe('1 zi 1 h')
    expect(formatMinutesRo(4320)).toBe('3 zile')
  })
})

describe('buildViewingReminderIcs', () => {
  const result = buildViewingReminders([
    row({ id: 'a', propertyAddress: 'Str. Exemplu 1' }),
    row({ id: 'p', status: 'pending', startTime: '12:00', endTime: '13:00' }),
    row({ id: 'c', status: 'cancelled', startTime: '14:00', endTime: '15:00' }),
  ], { now })

  it('confirmed only by default, with VALARMs and no-scheduler description', () => {
    const { ics, included, excludedPending } = buildViewingReminderIcs(result, { now })
    expect(included).toBe(1)
    expect(excludedPending).toBe(1)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(ics).toContain('TRIGGER:-P1D')
    expect(ics).toContain('TRIGGER:-PT1H')
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2)
    expect(ics.replace(/\r\n /g, '')).toContain('HQS nu trimite mementouri automate')
    expect(ics).not.toContain('viewing-c@')
    expect(ics).not.toContain('viewing-p@')
  })

  it('pending included only on request, tentative and labelled', () => {
    const { ics, included, excludedPending } = buildViewingReminderIcs(
      result, { now, includePending: true },
    )
    expect(included).toBe(2)
    expect(excludedPending).toBe(0)
    expect(ics).toContain('STATUS:TENTATIVE')
    expect(ics).toContain('(în așteptare)')
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(4)
  })
})
