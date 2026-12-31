import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Phase 74 guard: the launch runbooks/scripts must never accumulate a
 * real credential, and the rotation runbook must keep covering every
 * secret name the app reads (docs/environment.md). Patterns match
 * token *shapes*, not names — naming a secret is required, pasting
 * one fails the suite.
 */
const TOKEN_SHAPES: Array<{ label: string; pattern: RegExp }> = [
  { label: 'GitHub classic PAT', pattern: /\bghp_[A-Za-z0-9]{20,}/ },
  { label: 'GitHub fine-grained PAT', pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}/ },
  { label: 'GitHub OAuth/server token', pattern: /\bgh[osru]_[A-Za-z0-9]{20,}/ },
  { label: 'OpenAI-style key', pattern: /\bsk-[A-Za-z0-9]{20,}/ },
  { label: 'AWS access key id', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'JWT', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { label: 'private key block', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
]

const SECRET_NAMES = [
  'CLOUDFLARE_API_TOKEN',
  'SUPABASE_SERVICE_ROLE_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'ZAI_API_KEY',
  'RESEND_API_KEY',
  'ALERT_RUN_SECRET',
  'TWILIO_AUTH_TOKEN',
  'SIGNING_API_KEY',
  'SIGNING_WEBHOOK_SECRET',
  'AUTH_SMOKE_PASSWORD',
]

function filesIn(dir: string, suffixes: string[]): string[] {
  return readdirSync(path.join(process.cwd(), dir))
    .filter((name) => suffixes.some((suffix) => name.endsWith(suffix)))
    .map((name) => path.join(dir, name))
}

describe('token rotation preparation (Phase 74)', () => {
  it('no token-shaped string in docs/ or scripts/', () => {
    const offenders: string[] = []
    for (const rel of [...filesIn('docs', ['.md']), ...filesIn('scripts', ['.ts', '.mjs'])]) {
      const text = readFileSync(path.join(process.cwd(), rel), 'utf8')
      for (const { label, pattern } of TOKEN_SHAPES) {
        if (pattern.test(text)) offenders.push(`${rel}: ${label}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('rotation runbook covers every secret name and states nothing was rotated', () => {
    const doc = readFileSync(path.join(process.cwd(), 'docs/token-rotation.md'), 'utf8')
    for (const name of SECRET_NAMES) expect(doc, name).toContain(name)
    expect(doc).toContain('nothing rotated here')
    expect(doc).toContain('2026-12-27')
    // Publishable vs service-role distinction must stay explicit.
    expect(doc).toContain('publishable')
    expect(doc).toContain('bypasses RLS')
  })
})
