import { describe, expect, it } from 'vitest'

import {
  bucharestWallToInstant,
  generateViewingSlots,
  isValidPreferredDate,
  recommendedViewingSlots,
  type AvailabilityPayload,
} from './viewing-availability'

const agent = { id: 'agent-1', name: 'Agent Real', role: 'AGENT' as const }
const other = { id: 'agent-2', name: 'Alt Agent', role: 'AGENT' as const }

function payload(overrides: Partial<AvailabilityPayload> = {}): AvailabilityPayload {
  return {
    agents: [agent],
    windows: [{
      agentId: agent.id, weekday: 1, startTime: '09:00', endTime: '12:00',
      slotMinutes: 60, bufferMinutes: 0,
    }],
    exceptions: [],
    busy: [],
    preferredAgentId: null,
    ...overrides,
  }
}

// Monday 2026-12-28 06:00 Bucharest = 04:00 UTC (EET, UTC+2).
const mondayMorning = new Date('2026-12-28T04:00:00Z')

describe('bucharestWallToInstant', () => {
  it('converts winter and summer wall times with the right offset', () => {
    expect(bucharestWallToInstant('2026-12-28', '09:00')?.toISOString())
      .toBe('2026-12-28T07:00:00.000Z')
    expect(bucharestWallToInstant('2026-07-01', '09:00')?.toISOString())
      .toBe('2026-07-01T06:00:00.000Z')
  })

  it('rejects nonexistent spring-forward wall times', () => {
    // 2026-03-29 03:00 -> 04:00 in Europe/Bucharest.
    expect(bucharestWallToInstant('2026-03-29', '03:30')).toBeNull()
    expect(bucharestWallToInstant('2026-03-29', '04:30')?.toISOString())
      .toBe('2026-03-29T01:30:00.000Z')
  })

  it('resolves ambiguous fall-back times to the first occurrence', () => {
    // 2026-10-25 04:00 -> 03:00; 03:30 happens twice, first is EEST.
    expect(bucharestWallToInstant('2026-10-25', '03:30')?.toISOString())
      .toBe('2026-10-25T00:30:00.000Z')
  })
})

describe('generateViewingSlots', () => {
  it('generates slots only from declared windows', () => {
    const slots = generateViewingSlots(payload(), { now: mondayMorning })
    // Mondays 2026-12-28 (lead time 2h: 09:00 is exactly 3h ahead),
    // 2027-01-04, 2027-01-11 within the 14-day horizon.
    expect(slots.map((slot) => `${slot.date} ${slot.startTime}`)).toEqual([
      '2026-12-28 09:00', '2026-12-28 10:00', '2026-12-28 11:00',
      '2027-01-04 09:00', '2027-01-04 10:00', '2027-01-04 11:00',
      '2027-01-11 09:00', '2027-01-11 10:00', '2027-01-11 11:00',
    ])
    expect(slots[0]?.startAt).toBe('2026-12-28T07:00:00.000Z')
  })

  it('returns nothing when no agent declared availability', () => {
    expect(generateViewingSlots(payload({ windows: [] }), { now: mondayMorning })).toEqual([])
    expect(generateViewingSlots(payload({ agents: [] }), { now: mondayMorning })).toEqual([])
  })

  it('honours lead time, buffer and slot length', () => {
    const slots = generateViewingSlots(payload({
      windows: [{
        agentId: agent.id, weekday: 1, startTime: '09:00', endTime: '12:00',
        slotMinutes: 45, bufferMinutes: 15,
      }],
    }), { now: new Date('2026-12-28T05:30:00Z') }) // 07:30 Bucharest
    const firstDay = slots.filter((slot) => slot.date === '2026-12-28')
    // Lead time pushes earliest start to 09:30, so 09:00 is dropped.
    expect(firstDay.map((slot) => slot.startTime)).toEqual(['10:00', '11:00'])
    expect(firstDay[0]?.endTime).toBe('10:45')
  })

  it('removes slots conflicting with existing appointments', () => {
    const slots = generateViewingSlots(payload({
      busy: [{ agentId: agent.id, startAt: '2026-12-28T07:30:00Z', endAt: '2026-12-28T08:30:00Z' }],
    }), { now: mondayMorning })
    const firstDay = slots.filter((slot) => slot.date === '2026-12-28')
    expect(firstDay.map((slot) => slot.startTime)).toEqual(['11:00'])
  })

  it('applies day-off and extra-window exceptions', () => {
    const slots = generateViewingSlots(payload({
      exceptions: [
        {
          agentId: agent.id, date: '2027-01-04', isOff: true,
          startTime: null, endTime: null, slotMinutes: 60, bufferMinutes: 0,
        },
        {
          agentId: agent.id, date: '2026-12-29', isOff: false,
          startTime: '17:00', endTime: '19:00', slotMinutes: 60, bufferMinutes: 0,
        },
      ],
    }), { now: mondayMorning })
    expect(slots.some((slot) => slot.date === '2027-01-04')).toBe(false)
    expect(slots.filter((slot) => slot.date === '2026-12-29').map((s) => s.startTime))
      .toEqual(['17:00', '18:00'])
  })

  it('keeps wall times stable across the spring DST change', () => {
    // Sunday window 09:00-11:00; 2026-03-29 is DST switch day.
    const slots = generateViewingSlots(payload({
      windows: [{
        agentId: agent.id, weekday: 7, startTime: '09:00', endTime: '11:00',
        slotMinutes: 60, bufferMinutes: 0,
      }],
    }), { now: new Date('2026-03-27T10:00:00Z') })
    const dstDay = slots.filter((slot) => slot.date === '2026-03-29')
    expect(dstDay.map((slot) => slot.startTime)).toEqual(['09:00', '10:00'])
    expect(dstDay[0]?.startAt).toBe('2026-03-29T06:00:00.000Z') // EEST UTC+3
    const nextWeek = slots.filter((slot) => slot.date === '2026-04-05')
    expect(nextWeek[0]?.startAt).toBe('2026-04-05T06:00:00.000Z')
  })

  it('prefers the listing agent on tied start times', () => {
    const slots = generateViewingSlots(payload({
      agents: [agent, other],
      windows: [
        { agentId: agent.id, weekday: 1, startTime: '09:00', endTime: '10:00', slotMinutes: 60, bufferMinutes: 0 },
        { agentId: other.id, weekday: 1, startTime: '09:00', endTime: '10:00', slotMinutes: 60, bufferMinutes: 0 },
      ],
      preferredAgentId: other.id,
    }), { now: mondayMorning })
    expect(slots[0]?.agentId).toBe(other.id)
    expect(recommendedViewingSlots(slots, 6)[0]?.agentId).toBe(other.id)
  })
})

describe('isValidPreferredDate', () => {
  it('accepts only future dates inside the horizon', () => {
    expect(isValidPreferredDate('2026-12-28', mondayMorning)).toBe(false)
    expect(isValidPreferredDate('2026-12-29', mondayMorning)).toBe(true)
    expect(isValidPreferredDate('2027-01-11', mondayMorning)).toBe(true)
    expect(isValidPreferredDate('2027-01-12', mondayMorning)).toBe(false)
    expect(isValidPreferredDate('29-12-2026', mondayMorning)).toBe(false)
  })
})
