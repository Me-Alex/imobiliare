import { describe, expect, it } from 'vitest'
import {
  assessGoLiveReadiness,
  readinessBlockers,
  wranglerVarNames,
  type RepoFacts,
} from './go-live-readiness'

const GOOD_REPO: RepoFacts = {
  packageScripts: ['cf:build', 'cf:verify', 'lint', 'test', 'typecheck'],
  wranglerToml: [
    'name = "hqs-imobiliare"',
    'compatibility_flags = ["nodejs_compat"]',
    '[[d1_databases]]',
    'binding = "DB"',
    '[vars]',
    'NEXT_PUBLIC_SITE_URL = "https://example.invalid"',
  ].join('\n'),
  docs: ['deploy-runbook.md', 'environment.md', 'legal-launch.md', 'demo-cleanup.md'],
}

const GOOD_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://project.example.invalid',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'publishable-value',
  NEXT_PUBLIC_SITE_URL: 'https://example.invalid',
}

describe('assessGoLiveReadiness (Phase 71)', () => {
  it('reports no blockers for a configured environment and intact repo', () => {
    const findings = assessGoLiveReadiness(GOOD_ENV, GOOD_REPO)
    expect(readinessBlockers(findings)).toEqual([])
    // Manual dashboard steps are always present: green ≠ deployed.
    expect(findings.some((f) => f.level === 'manual')).toBe(true)
  })

  it('blocks on missing or invalid required variables, by name only', () => {
    const findings = assessGoLiveReadiness(
      { NEXT_PUBLIC_SUPABASE_URL: 'not a url' },
      GOOD_REPO,
    )
    const ids = readinessBlockers(findings).map((f) => f.id)
    expect(ids).toContain('env:NEXT_PUBLIC_SUPABASE_URL')
    expect(ids).toContain('env:NEXT_PUBLIC_SUPABASE_ANON_KEY')
  })

  it('never leaks a variable value into findings', () => {
    const secret = 'super-secret-value-12345'
    const findings = assessGoLiveReadiness(
      { ...GOOD_ENV, RESEND_API_KEY: secret, SUPABASE_SERVICE_ROLE_KEY: secret },
      GOOD_REPO,
    )
    expect(JSON.stringify(findings)).not.toContain(secret)
  })

  it('blocks on production-forbidden switches', () => {
    const findings = assessGoLiveReadiness(
      { ...GOOD_ENV, NEXT_PUBLIC_DEMO_MODE: '1', NEXT_PUBLIC_ENABLE_DEV_PREVIEWS: 'true' },
      GOOD_REPO,
    )
    const ids = readinessBlockers(findings).map((f) => f.id)
    expect(ids).toContain('env:NEXT_PUBLIC_DEMO_MODE')
    expect(ids).toContain('env:NEXT_PUBLIC_ENABLE_DEV_PREVIEWS')
  })

  it('warns on half-configured paired features and external signing', () => {
    const findings = assessGoLiveReadiness(
      { ...GOOD_ENV, RESEND_API_KEY: 'x', SIGNING_PROVIDER: 'external' },
      GOOD_REPO,
    )
    const warnings = findings.filter((f) => f.level === 'warning').map((f) => f.id)
    expect(warnings).toContain('env-pair:notification email')
    expect(warnings).toContain('env-pair:signing')
    expect(readinessBlockers(findings)).toEqual([])
  })

  it('blocks on missing deploy scripts and secret names in wrangler [vars]', () => {
    const findings = assessGoLiveReadiness(GOOD_ENV, {
      ...GOOD_REPO,
      packageScripts: ['lint'],
      wranglerToml: 'compatibility_flags = ["nodejs_compat"]\n[vars]\nRESEND_API_KEY = "x"\n',
    })
    const ids = readinessBlockers(findings).map((f) => f.id)
    expect(ids).toContain('script:cf:build')
    expect(ids).toContain('wrangler:var:RESEND_API_KEY')
  })

  it('parses only [vars] names from wrangler.toml', () => {
    expect(wranglerVarNames(GOOD_REPO.wranglerToml!)).toEqual(['NEXT_PUBLIC_SITE_URL'])
    expect(wranglerVarNames('name = "x"\n')).toEqual([])
  })
})
