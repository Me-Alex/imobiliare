import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  HEALTH_DEPTH_ADMIN,
  HEALTH_DEPTH_PUBLIC,
  probeD1,
  probeSummary,
  probeSupabase,
} from './health-depth'

const root = path.join(__dirname, '..', '..')
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8')

describe('dependency probes (Phase 99)', () => {
  it('supabase: not_configured without env, ok/unavailable by response', async () => {
    expect(await probeSupabase({})).toBe('not_configured')
    const env = { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' }
    const okFetch = async () => ({ ok: true }) as Response
    const badFetch = async () => ({ ok: false }) as Response
    const throwFetch = async () => { throw new Error('down') }
    expect(await probeSupabase(env, okFetch as typeof fetch)).toBe('ok')
    expect(await probeSupabase(env, badFetch as typeof fetch)).toBe('unavailable')
    expect(await probeSupabase(env, throwFetch as unknown as typeof fetch)).toBe('unavailable')
  })
  it('supabase probe times out instead of hanging', async () => {
    const env = { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' }
    const hang = () => new Promise<Response>(() => {})
    expect(await probeSupabase(env, hang as unknown as typeof fetch, 20)).toBe('unavailable')
  })
  it('d1: null db is not_configured, failure is unavailable, never ok', async () => {
    expect(await probeD1(null)).toBe('not_configured')
    expect(await probeD1({ $queryRaw: async () => [{ 1: 1 }] })).toBe('ok')
    expect(await probeD1({ $queryRaw: async () => { throw new Error('down') } })).toBe('unavailable')
  })
  it('summary labels basis and public-probe limit', () => {
    const summary = probeSummary({ supabase: 'ok', d1: 'unavailable' })
    expect(summary).toContain('NU răspunde')
    expect(summary).toContain('doar configurarea')
  })
})

describe('health depth wiring guards', () => {
  it('public health labels config-only and probes nothing', () => {
    const route = read('src/app/api/health/route.ts')
    expect(route).toContain('depth: HEALTH_DEPTH_PUBLIC')
    expect(route).not.toContain('probeSupabase')
    expect(route).not.toContain('probeD1')
    expect(HEALTH_DEPTH_PUBLIC).toBe('config-only')
    expect(HEALTH_DEPTH_ADMIN).toBe('config+dependency-probes')
  })
  it('admin dashboard runs probes; admin card shows summary, no uptime %', () => {
    expect(read('src/app/api/admin/dashboard/route.ts')).toContain('probeSupabase(process.env)')
    const admin = read('src/views/admin-page.tsx')
    expect(admin).toContain('data.health.probes.summary')
    expect(admin).not.toMatch(/uptime[^<]{0,40}%/i)
  })
  it('runbook indexed, claims no monitor and no uptime figure', () => {
    const doc = read('docs/uptime-cost-monitoring.md')
    expect(doc).toContain('No external monitor has been')
    expect(doc).toContain('names only')
    expect(read('docs/README.md')).toContain('uptime-cost-monitoring.md')
  })
})
