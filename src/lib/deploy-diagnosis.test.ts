import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { diagnoseDeployment } from './deploy-diagnosis'

const FULL = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://project.example.invalid',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-value-must-not-leak',
  NEXT_PUBLIC_SITE_URL: 'https://hqsimobiliare.ro',
  RESEND_API_KEY: 'resend-value-must-not-leak',
  NOTIFICATION_FROM_EMAIL: 'notificari@example.ro',
  ALERT_RUN_SECRET: 'alert-value-must-not-leak',
  OSRM_API_URL: 'https://osrm.example.invalid',
}

describe('deploy diagnosis (Phase 102)', () => {
  it('blocks on missing required configuration with consequences', () => {
    const diagnosis = diagnoseDeployment({})
    const blockers = diagnosis.findings.filter((f) => f.level === 'blocker')
    expect(blockers.map((f) => f.id)).toEqual([
      'env:NEXT_PUBLIC_SUPABASE_URL',
      'env:NEXT_PUBLIC_SUPABASE_ANON_KEY',
    ])
    expect(diagnosis.verdict).toContain('blocantă')
    expect(diagnosis.featureGroups.find((g) => g.id === 'auth')?.state).toBe('off')
  })

  it('never leaks a single env value, even secret-looking ones', () => {
    const serialized = JSON.stringify(diagnoseDeployment(FULL, {
      supabase: 'ok',
      d1: 'ok',
    }))
    for (const value of Object.values(FULL)) {
      expect(serialized).not.toContain(value)
    }
  })

  it('flags half-configured email, demo/dev flags and external signing gaps', () => {
    const diagnosis = diagnoseDeployment({
      ...FULL,
      NOTIFICATION_FROM_EMAIL: undefined,
      NEXT_PUBLIC_DEMO_MODE: 'true',
      NEXT_PUBLIC_ENABLE_DEV_PREVIEWS: '1',
      SIGNING_PROVIDER: 'external',
    })
    const ids = diagnosis.findings.map((f) => f.id)
    expect(ids).toContain('feature:email')
    expect(ids).toContain('env:NEXT_PUBLIC_DEMO_MODE')
    expect(ids).toContain('env:NEXT_PUBLIC_ENABLE_DEV_PREVIEWS')
    expect(ids).toContain('feature:signing')
    expect(diagnosis.featureGroups.find((g) => g.id === 'email')?.state).toBe('partial')
  })

  it('states what the app cannot know about its own deploy', () => {
    const diagnosis = diagnoseDeployment(FULL)
    const manual = diagnosis.findings.filter((f) => f.level === 'manual')
    expect(manual.map((f) => f.id)).toEqual([
      'deploy:path',
      'deploy:build-time-vars',
      'deploy:secrets-rotation',
    ])
    expect(diagnosis.basis).toContain('nicio valoare de secret')
  })

  it('turns failed probes into warnings, not silence', () => {
    const diagnosis = diagnoseDeployment(FULL, {
      supabase: 'unavailable',
      d1: 'not_configured',
    })
    expect(diagnosis.findings.some((f) => f.id === 'probe:supabase')).toBe(true)
    expect(diagnosis.findings.some((f) => f.id === 'probe:d1')).toBe(true)
  })

  it('guard: diagnosis is wired admin-only, not into public health', () => {
    const dashboard = readFileSync(
      path.join(process.cwd(), 'src/app/api/admin/dashboard/route.ts'),
      'utf8',
    )
    expect(dashboard).toContain('diagnoseDeployment')
    const health = readFileSync(
      path.join(process.cwd(), 'src/app/api/health/route.ts'),
      'utf8',
    )
    expect(health).not.toContain('diagnoseDeployment')
  })
})
