import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  canCancelViewing,
  canRescheduleViewing,
  rescheduleErrorMessage,
  statusAfterReschedule,
  validateReschedule,
  viewingEventMatchesStatus,
  viewingNotifyDedupeKey,
} from './viewing-reschedule'

const NOW = new Date('2027-01-01T08:00:00Z')
const slot = {
  currentStatus: 'CONFIRMED',
  currentStartAt: '2027-01-02T10:00:00Z',
  currentEndAt: '2027-01-02T11:00:00Z',
  newStartAt: '2027-01-03T10:00:00Z',
  newEndAt: '2027-01-03T11:00:00Z',
  actor: 'client' as const,
}

describe('viewing reschedule state machine', () => {
  it('only active viewings reschedule; agency may cancel checked-in', () => {
    expect(canRescheduleViewing('PENDING')).toBe(true)
    expect(canRescheduleViewing('confirmed')).toBe(true)
    expect(canRescheduleViewing('CHECKED_IN')).toBe(false)
    expect(canRescheduleViewing('COMPLETED')).toBe(false)
    expect(canCancelViewing('CHECKED_IN', 'agency')).toBe(true)
    expect(canCancelViewing('CHECKED_IN', 'client')).toBe(false)
    expect(canCancelViewing('NO_SHOW', 'agency')).toBe(false)
  })

  it('client reschedule needs reconfirmation; agency keeps confirmed', () => {
    expect(statusAfterReschedule('CONFIRMED', 'client')).toBe('PENDING')
    expect(statusAfterReschedule('CONFIRMED', 'agency')).toBe('CONFIRMED')
    expect(statusAfterReschedule('REQUESTED', 'agency')).toBe('PENDING')
    const result = validateReschedule(slot, NOW)
    expect(result).toEqual({ ok: true, nextStatus: 'PENDING', durationMinutes: 60 })
  })

  it('rejects past, too-soon, same and absurd slots with reasons', () => {
    expect(validateReschedule({ ...slot, newStartAt: '2027-01-01T08:30:00Z', newEndAt: '2027-01-01T09:30:00Z' }, NOW))
      .toMatchObject({ ok: false })
    expect(validateReschedule({ ...slot, newStartAt: slot.currentStartAt, newEndAt: slot.currentEndAt }, NOW))
      .toMatchObject({ ok: false, error: expect.stringContaining('deja intervalul') })
    expect(validateReschedule({ ...slot, newEndAt: '2027-01-03T10:05:00Z' }, NOW))
      .toMatchObject({ ok: false, error: expect.stringContaining('Durata') })
    expect(validateReschedule({ ...slot, currentStatus: 'COMPLETED' }, NOW))
      .toMatchObject({ ok: false, error: expect.stringContaining('activă') })
  })

  it('slot conflict keeps the original and says so', () => {
    const message = rescheduleErrorMessage({
      code: '23P01', message: 'conflicting key value violates exclusion constraint',
    })
    expect(message).toContain('rămâne neschimbată')
    expect(rescheduleErrorMessage({ message: 'Doar personalul poate reprograma o vizionare activă' }))
      .toContain('nu este încă activată')
  })
})

describe('viewing notify events', () => {
  it('event must match stored status; dedupe is per row version', () => {
    expect(viewingEventMatchesStatus('cancelled', 'CANCELLED_BY_AGENT')).toBe(true)
    expect(viewingEventMatchesStatus('cancelled', 'CONFIRMED')).toBe(false)
    expect(viewingEventMatchesStatus('rescheduled', 'PENDING')).toBe(true)
    expect(viewingEventMatchesStatus('requested', 'CONFIRMED')).toBe(false)
    expect(viewingNotifyDedupeKey('a1', 'rescheduled', '2027-01-01T10:00:00Z', 'Agent@Example.ro'))
      .toBe('viewing:a1:rescheduled:2027-01-01T10:00:00Z:agent@example.ro')
  })

  it('notify route stays behind authenticated account + RLS re-read', () => {
    const route = readFileSync(
      path.join(process.cwd(), 'src/app/api/viewings/notify/route.ts'), 'utf8',
    )
    const authAt = route.indexOf('requireAuthenticatedAccount(request)')
    const readAt = route.indexOf(".from('appointments')")
    expect(authAt).toBeGreaterThan(-1)
    expect(readAt).toBeGreaterThan(authAt)
    expect(route).toContain('viewingEventMatchesStatus')
  })

  it('migration allows client reschedule and extends availability guard', () => {
    const sql = readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20270101030000_viewing_reschedule.sql'),
      'utf8',
    )
    expect(sql).toContain('appointments_client_reschedule')
    expect(sql).toContain('guard_viewing_booking_reschedule_trigger')
    expect(sql).toContain('create or replace function private.enforce_appointment_flow()')
  })
})
