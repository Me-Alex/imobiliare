import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CONVERSION_AUDIT_CRITERIA,
  contactCtaAvailable,
  listingCtaState,
} from './conversion-friction'

describe('listing CTA friction states (Phase 88)', () => {
  it('demo listings explain instead of offering viewing/contact', () => {
    for (const role of [null, 'CLIENT', 'OWNER', 'AGENT', 'ADMIN']) {
      const state = listingCtaState({ isDemo: true, role })
      expect(state.kind).toBe('demo')
      if (state.kind === 'demo') expect(state.explanation).toContain('demonstrativ')
      expect(contactCtaAvailable({ isDemo: true, role })).toBe(false)
    }
  })

  it('staff accounts get an explanation, not a vanished button', () => {
    for (const role of ['AGENT', 'ADMIN']) {
      const state = listingCtaState({ isDemo: false, role })
      expect(state.kind).toBe('staff')
      if (state.kind === 'staff') expect(state.explanation).toContain('Agenda vizionărilor')
      expect(contactCtaAvailable({ isDemo: false, role })).toBe(true)
    }
  })

  it('signed-out and client/owner can schedule; auth need is explicit', () => {
    expect(listingCtaState({ isDemo: false, role: null })).toEqual({
      kind: 'schedule', requiresAuth: true,
    })
    expect(listingCtaState({ isDemo: false, role: 'CLIENT' })).toEqual({
      kind: 'schedule', requiresAuth: false,
    })
    expect(listingCtaState({ isDemo: false, role: 'OWNER' }).kind).toBe('schedule')
  })

  it('audit criteria are measurable observations, not invented targets', () => {
    expect(CONVERSION_AUDIT_CRITERIA.length).toBeGreaterThanOrEqual(8)
    for (const item of CONVERSION_AUDIT_CRITERIA) {
      expect(item.measure.length).toBeGreaterThan(0)
      expect(item.criterion).not.toMatch(/%|conversie de \d/)
    }
  })

  it('property page actually renders the states (no silent CTA)', () => {
    const source = readFileSync(
      path.join(process.cwd(), 'src/views/property-page.tsx'), 'utf8')
    expect(source).toContain('listingCtaState')
    expect(source).toContain('ctaState.explanation')
    expect(source).toContain('contactCtaAvailable')
  })
})
