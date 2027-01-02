import { describe, expect, it } from 'vitest'
import {
  CLOSED_PROPERTY_STATUSES,
  formatAdminDateTime,
  PROPERTY_STATUS_LABELS,
  STATUS_LABELS,
  statusTone,
} from './admin-labels'

describe('admin-labels helpers', () => {
  it('maps positive, negative, and pending statuses to semantic tones', () => {
    expect(statusTone('PUBLISHED')).toContain('emerald')
    expect(statusTone('REJECTED')).toContain('rose')
    expect(statusTone('IN_REVIEW')).toContain('amber')
    expect(statusTone('DRAFT')).toContain('slate')
  })

  it('formats missing or invalid dates safely in Romanian', () => {
    expect(formatAdminDateTime(null)).toBe('Fără termen')
    expect(formatAdminDateTime('not-a-date')).toBe('Dată indisponibilă')
    expect(formatAdminDateTime('2026-08-15T10:30:00Z')).toContain('2026')
  })

  it('tracks closed property statuses and Romanian labels', () => {
    expect(CLOSED_PROPERTY_STATUSES.has('SOLD')).toBe(true)
    expect(CLOSED_PROPERTY_STATUSES.has('PUBLISHED')).toBe(false)
    expect(PROPERTY_STATUS_LABELS.PUBLISHED).toBe('Publicată')
    expect(STATUS_LABELS.CONFIRMED).toBe('Confirmată')
  })
})
