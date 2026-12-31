import { describe, expect, it } from 'vitest'
import {
  ALERT_RUN_ENDPOINT,
  ALERT_RUN_SECRET_HEADER,
  assessEmailSchedulerReadiness,
  emailSchedulerBlockers,
  senderDomain,
} from './email-scheduler-readiness'

const LONG_SECRET = 'x'.repeat(40)

describe('assessEmailSchedulerReadiness (Phase 76)', () => {
  it('reports honest not-configured states when nothing is set', () => {
    const readiness = assessEmailSchedulerReadiness({})
    expect(readiness.email).toBe('not_configured')
    expect(readiness.scheduler).toBe('not_configured')
    expect(readiness.savedSearchMatching).toBe('not_configured')
    expect(emailSchedulerBlockers(readiness)).toEqual([])
    const text = JSON.stringify(readiness.findings)
    expect(text).toContain('in-app only')
    expect(text).toContain(ALERT_RUN_ENDPOINT)
  })

  it('flags half-configured email in both directions, naming the missing variable', () => {
    const keyOnly = assessEmailSchedulerReadiness({ RESEND_API_KEY: 're_test' })
    expect(keyOnly.email).toBe('half_configured')
    expect(JSON.stringify(keyOnly.findings)).toContain('NOTIFICATION_FROM_EMAIL is missing')

    const fromOnly = assessEmailSchedulerReadiness({
      NOTIFICATION_FROM_EMAIL: 'HQS <alerte@example.ro>',
    })
    expect(fromOnly.email).toBe('half_configured')
    expect(JSON.stringify(fromOnly.findings)).toContain('RESEND_API_KEY is missing')
  })

  it('blocks on a malformed sender and never echoes values', () => {
    const readiness = assessEmailSchedulerReadiness({
      RESEND_API_KEY: 're_secret_value_123',
      NOTIFICATION_FROM_EMAIL: 'not-an-address',
      ALERT_RUN_SECRET: LONG_SECRET,
    })
    expect(readiness.email).toBe('half_configured')
    expect(emailSchedulerBlockers(readiness).map((f) => f.id)).toEqual(['email:sender-format'])
    const text = JSON.stringify(readiness)
    expect(text).not.toContain('re_secret_value_123')
    expect(text).not.toContain(LONG_SECRET)
    expect(text).not.toContain('not-an-address')
  })

  it('configured means present-but-unverified, with manual verification steps', () => {
    const readiness = assessEmailSchedulerReadiness({
      RESEND_API_KEY: 're_test',
      NOTIFICATION_FROM_EMAIL: 'HQS Imobiliare <alerte@hqsimobiliare.ro>',
      ALERT_RUN_SECRET: LONG_SECRET,
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-value',
      NEXT_PUBLIC_SITE_URL: 'https://hqsimobiliare.ro',
    })
    expect(readiness.email).toBe('configured_unverified')
    expect(readiness.scheduler).toBe('configured_unverified')
    expect(readiness.savedSearchMatching).toBe('configured_unverified')
    const manual = readiness.findings.filter((f) => f.level === 'manual')
    expect(manual.length).toBeGreaterThanOrEqual(2)
    const text = JSON.stringify(readiness.findings)
    expect(text).toContain(ALERT_RUN_SECRET_HEADER)
    expect(text).toContain('hourly')
    expect(text).not.toContain('service-role-value')
  })

  it('warns on a short scheduler secret without showing it', () => {
    const readiness = assessEmailSchedulerReadiness({ ALERT_RUN_SECRET: 'short' })
    expect(readiness.scheduler).toBe('configured_unverified')
    expect(readiness.findings.some((f) => f.id === 'scheduler:secret-short')).toBe(true)
  })
})

describe('senderDomain (Phase 76)', () => {
  it('accepts bare and display-name senders, rejects the rest', () => {
    expect(senderDomain('alerte@example.ro')).toBe('example.ro')
    expect(senderDomain('HQS <alerte@Sub.Example.RO>')).toBe('sub.example.ro')
    expect(senderDomain('not-an-address')).toBeNull()
    expect(senderDomain('a@nodot')).toBeNull()
    expect(senderDomain('')).toBeNull()
    expect(senderDomain(undefined)).toBeNull()
  })
})
