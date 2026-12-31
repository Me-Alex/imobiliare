import { describe, expect, it } from 'vitest'
import {
  canAppeal,
  isModerationSchemaMissingError,
  moderationTransition,
  validateReason,
  validateReport,
} from './listing-moderation'

describe('listing moderation (Phase 82)', () => {
  it('allows only the honest state machine moves', () => {
    expect(moderationTransition('OPEN', 'takedown')).toEqual({ ok: true, next: 'ACTIONED' })
    expect(moderationTransition('OPEN', 'dismiss')).toEqual({ ok: true, next: 'DISMISSED' })
    expect(moderationTransition('APPEALED', 'restore')).toEqual({ ok: true, next: 'RESTORED' })
    expect(moderationTransition('APPEALED', 'reject_appeal')).toEqual({ ok: true, next: 'ACTIONED' })
    expect(moderationTransition('DISMISSED', 'takedown').ok).toBe(false)
    expect(moderationTransition('OPEN', 'restore').ok).toBe(false)
    expect(moderationTransition('OPEN', 'delete').ok).toBe(false)
  })

  it('appeal only from a takedown', () => {
    expect(canAppeal('ACTIONED')).toBe(true)
    expect(canAppeal('OPEN')).toBe(false)
    expect(canAppeal('APPEALED')).toBe(false)
    expect(canAppeal('RESTORED')).toBe(false)
  })

  it('validates report category and details', () => {
    expect(validateReport({ category: 'indisponibil' }).ok).toBe(true)
    expect(validateReport({ category: 'spam' }).ok).toBe(false)
    expect(validateReport({ category: 'altul', details: 'scurt' }).ok).toBe(false)
    expect(validateReport({ category: 'altul', details: 'descriere suficient de lungă' }).ok).toBe(true)
    expect(validateReport({ category: 'duplicat', details: 'x'.repeat(1001) }).ok).toBe(false)
  })

  it('takedown/appeal reasons must be recorded explanations', () => {
    expect(validateReason('prea scur', 'Motivul').ok).toBe(false)
    expect(validateReason('Proprietatea a fost vândută, confirmat telefonic.', 'Motivul').ok).toBe(true)
    expect(validateReason(null, 'Motivul').ok).toBe(false)
  })

  it('classifies pre-migration errors only', () => {
    expect(isModerationSchemaMissingError({ code: '42P01', message: 'relation listing_reports does not exist' })).toBe(true)
    expect(isModerationSchemaMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isModerationSchemaMissingError(null)).toBe(false)
  })
})
