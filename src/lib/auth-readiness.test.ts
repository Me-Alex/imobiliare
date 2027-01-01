import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  assessAuthReadiness,
  authReadinessBlockers,
  requiredAuthAllowList,
} from './auth-readiness'
import { getAuthCallbackUrl } from './auth-return'

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), 'utf8')

describe('requiredAuthAllowList (Phase 77)', () => {
  it('enumerates all three callback URLs per origin, deduplicated', () => {
    const { urls, rejected } = requiredAuthAllowList([
      'https://hqsimobiliare.ro/some/path',
      'https://hqsimobiliare.ro',
      'http://localhost:3000',
    ])
    expect(rejected).toEqual([])
    expect(urls).toEqual([
      'https://hqsimobiliare.ro/login?auth_callback=google',
      'https://hqsimobiliare.ro/login?auth_callback=email',
      'https://hqsimobiliare.ro/login?auth_callback=recovery',
      'http://localhost:3000/login?auth_callback=google',
      'http://localhost:3000/login?auth_callback=email',
      'http://localhost:3000/login?auth_callback=recovery',
    ])
  })

  it('rejects non-http(s) and unparseable origins instead of dropping them silently', () => {
    const { urls, rejected } = requiredAuthAllowList(['ftp://example.ro', 'not a url'])
    expect(urls).toEqual([])
    expect(rejected).toEqual(['ftp://example.ro', 'not a url'])
  })
})

describe('assessAuthReadiness (Phase 77)', () => {
  it('blocks on missing Supabase configuration, by name only', () => {
    const { findings } = assessAuthReadiness({})
    expect(authReadinessBlockers(findings).map((f) => f.id)).toEqual([
      'env:NEXT_PUBLIC_SUPABASE_URL',
      'env:NEXT_PUBLIC_SUPABASE_ANON_KEY',
    ])
  })

  it('derives the allow-list from NEXT_PUBLIC_SITE_URL and never leaks values', () => {
    const { findings, allowListUrls } = assessAuthReadiness({
      NEXT_PUBLIC_SUPABASE_URL: 'https://project.example.invalid',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-secret-value',
      NEXT_PUBLIC_SITE_URL: 'https://hqsimobiliare.ro',
    })
    expect(authReadinessBlockers(findings)).toEqual([])
    expect(allowListUrls).toContain('https://hqsimobiliare.ro/login?auth_callback=google')
    expect(allowListUrls).toContain('https://hqsimobiliare.ro/login?auth_callback=email')
    expect(JSON.stringify(findings)).not.toContain('anon-secret-value')
    // Manual steps always remain: repo-side green ≠ live-tested.
    expect(findings.some((f) => f.level === 'manual')).toBe(true)
    expect(findings.some((f) => f.id === 'auth:password-reset' && f.level === 'manual')).toBe(true)
  })
})

describe('auth callback guard (Phase 77)', () => {
  it('pins the callback URL shape the allow-list depends on', () => {
    expect(getAuthCallbackUrl('google', 'https://example.ro'))
      .toBe('https://example.ro/login?auth_callback=google')
    expect(getAuthCallbackUrl('email', 'https://example.ro'))
      .toBe('https://example.ro/login?auth_callback=email')
    expect(getAuthCallbackUrl('recovery', 'https://example.ro'))
      .toBe('https://example.ro/login?auth_callback=recovery')
  })

  it('all redirect flows in auth-context use getAuthCallbackUrl with their kind', () => {
    const context = read('src/contexts/auth-context.tsx')
    expect(context).toContain("getAuthCallbackUrl('email', window.location.origin)")
    expect(context).toContain("getAuthCallbackUrl('google', window.location.origin)")
    expect(context).toContain("getAuthCallbackUrl('recovery', window.location.origin)")
    // No other hard-coded auth redirect target may appear unnoticed:
    // adding one must update the runbook allow-list in the same change.
    const redirectTargets = context.match(/emailRedirectTo:|redirectTo:/g) ?? []
    expect(redirectTargets).toHaveLength(3)
  })

  it('login route stays noindex and legacy links preserve the callback', () => {
    expect(read('src/app/login/page.tsx')).toContain('index: false')
    expect(read('src/lib/route-config.ts')).toContain('auth_callback')
  })

  it('runbook lists the exact allow-list URLs and the reset flow', () => {
    const doc = read('docs/auth-runbook.md')
    expect(doc).toContain('/login?auth_callback=google')
    expect(doc).toContain('/login?auth_callback=email')
    expect(doc).toContain('/login?auth_callback=recovery')
    expect(doc).toContain('resetPasswordForEmail')
    expect(doc).toContain('not live-tested')
  })
})
