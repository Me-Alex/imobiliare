import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  isContactRevealSchemaMissingError,
  normalizeRevealedContact,
  revealUnavailableReason,
  REVEAL_UNAVAILABLE_LABELS,
} from './contact-reveal'

describe('contact reveal (Phase 83)', () => {
  it('normalizes only real contact values', () => {
    expect(normalizeRevealedContact({ phone: ' 0700 ', email: '' })).toEqual({ phone: '0700', email: null })
    expect(normalizeRevealedContact({ phone: '', email: null })).toBeNull()
    expect(normalizeRevealedContact(null)).toBeNull()
    expect(normalizeRevealedContact('0700')).toBeNull()
  })

  it('maps RPC refusals to honest unavailable reasons', () => {
    expect(revealUnavailableReason('contact_not_opted_in')).toBe('not_opted_in')
    expect(revealUnavailableReason('contact_not_recorded')).toBe('no_contact')
    expect(revealUnavailableReason('agent_not_available')).toBe('agent_unavailable')
    expect(revealUnavailableReason('boom')).toBeNull()
    for (const label of Object.values(REVEAL_UNAVAILABLE_LABELS)) {
      expect(label).toContain('formularul de contact')
    }
  })

  it('classifies pre-migration errors only', () => {
    expect(isContactRevealSchemaMissingError({ code: '42883', message: 'function reveal_agent_contact does not exist' })).toBe(true)
    expect(isContactRevealSchemaMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
  })

  it('guard: public payloads carry no agent phone/email fields', () => {
    const root = process.cwd()
    const types = readFileSync(path.join(root, 'src/lib/types.ts'), 'utf8')
    const propertyBlock = types.slice(types.indexOf('export interface Property '), types.indexOf('export interface MarketDataPoint'))
    expect(propertyBlock).not.toMatch(/phone|email/i)
    const contactButton = readFileSync(path.join(root, 'src/components/agent-contact-button.tsx'), 'utf8')
    expect(contactButton).not.toMatch(/\.phone|\.email|tel:|mailto:/)
    const publicAgents = readFileSync(path.join(root, 'src/lib/public-agents.ts'), 'utf8')
    expect(publicAgents).toMatch(/never returns email or/)
  })
})
