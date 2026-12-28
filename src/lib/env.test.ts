import { describe, expect, it } from 'vitest'
import { checkEnvironment, isEnvironmentReady } from './env'

const ready = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_example',
}

describe('checkEnvironment', () => {
  it('reports required variables ok and optional ones missing', () => {
    const checks = checkEnvironment(ready)
    expect(checks.find((c) => c.name === 'NEXT_PUBLIC_SUPABASE_URL')?.state).toBe('ok')
    expect(checks.find((c) => c.name === 'ZAI_API_KEY')?.state).toBe('missing')
    expect(isEnvironmentReady(checks)).toBe(true)
  })

  it('flags missing required variables as not ready', () => {
    const checks = checkEnvironment({})
    expect(isEnvironmentReady(checks)).toBe(false)
  })

  it('flags malformed URLs as invalid, whitespace as missing', () => {
    const checks = checkEnvironment({
      NEXT_PUBLIC_SUPABASE_URL: 'not a url',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: '   ',
    })
    expect(checks.find((c) => c.name === 'NEXT_PUBLIC_SUPABASE_URL')?.state).toBe('invalid')
    expect(checks.find((c) => c.name === 'NEXT_PUBLIC_SUPABASE_ANON_KEY')?.state).toBe('missing')
    expect(isEnvironmentReady(checks)).toBe(false)
  })

  it('never includes values in the report', () => {
    const checks = checkEnvironment({ ...ready, ZAI_API_KEY: 'secret-value' })
    expect(JSON.stringify(checks)).not.toContain('secret-value')
    expect(JSON.stringify(checks)).not.toContain('sb_publishable_example')
  })
})
