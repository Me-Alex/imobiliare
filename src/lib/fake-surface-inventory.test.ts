import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { withDemoVirtualTour } from './demo-virtual-tours'
import type { Property } from './types'

/**
 * Fake-surface inventory (Phase 7 slice 8).
 *
 * Banned patterns that previously shipped invented people, numbers or
 * success states. Dev preview routes (404 in production) and tests are
 * excluded; everything else in src must stay clean.
 */

const SRC = path.join(process.cwd(), 'src')
const EXCLUDED_DIRS = new Set([path.join(SRC, 'app', 'dev')])

function sourceFiles(dir: string): string[] {
  if (EXCLUDED_DIRS.has(dir)) return []
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(ts|tsx)$/.test(entry) && !entry.endsWith('.test.ts') && !entry.endsWith('.test.tsx')
      ? [full]
      : []
  })
}

const FILES = sourceFiles(SRC).map((file) => ({
  file: path.relative(SRC, file),
  text: readFileSync(file, 'utf8'),
}))

function offenders(pattern: RegExp, allow: string[] = []): string[] {
  return FILES.filter(
    ({ file, text }) => pattern.test(text) && !allow.includes(file),
  ).map(({ file }) => file)
}

describe('fake-surface inventory', () => {
  it('no invented staff/leaderboard/mock people constants', () => {
    expect(
      offenders(/DEFAULT_STAFF|MOCK_LEADERBOARD|seedAvailability|COIN_ACHIEVEMENTS/),
    ).toEqual([])
  })

  it('no hardcoded Romanian phone numbers presented as contact data', () => {
    // Placeholders in form inputs are fine; tel: links / printed numbers are not.
    // identity-card only uses +40 700 000 000 as an input placeholder.
    expect(
      offenders(/tel:\+40|\+40 7\d\d \d{3} \d{3}/, [
        'components/documents-v2/identity-card.tsx',
      ]),
    ).toEqual([])
  })

  it('Math.random only for ids and sampled cleanup, never UI data', () => {
    expect(
      offenders(/Math\.random/, ['lib/storage.ts', 'lib/global-rate-limit.ts', 'lib/client-error-store.ts']),
    ).toEqual([])
  })

  it('dead fake modules stay deleted', () => {
    expect(existsSync(path.join(SRC, 'lib/notifications/email-templates.ts'))).toBe(false)
    expect(existsSync(path.join(SRC, 'components/features/activity-timeline.tsx'))).toBe(false)
    expect(existsSync(path.join(SRC, 'lib/viewing-schedule.ts'))).toBe(false)
  })

  it('no simulated network success outside dev previews', () => {
    expect(offenders(/simulate a \d+ ?ms|simulated success|fake success/i)).toEqual([])
  })

  it('no eval / Function constructor / innerHTML writes (Phase 40 sweep)', () => {
    expect(offenders(/\beval\s*\(|new Function\s*\(/)).toEqual([])
    expect(offenders(/\.innerHTML\s*=/)).toEqual([])
  })

  it('no dead href="#" or javascript: links (Phase 40 sweep)', () => {
    expect(offenders(/href=["']#["']|href=\{["']javascript:/)).toEqual([])
  })

  it('no TODO/FIXME/lorem placeholders in shipped source (Phase 40 sweep)', () => {
    expect(offenders(/\bTODO\b|\bFIXME\b|lorem ipsum/i)).toEqual([])
  })

  it('dangerouslySetInnerHTML only for escaped JSON-LD, static bootstrap, chart CSS', () => {
    const allowed = [
      'app/agenti/[slug]/page.tsx',
      'app/agenti/page.tsx',
      'app/en/zones/[slug]/[type]/page.tsx',
      'app/layout.tsx',
      'app/proiecte/[slug]/page.tsx',
      'app/proiecte/page.tsx',
      'app/proprietati/[slug]/page.tsx',
      'app/proprietati/page.tsx',
      'app/zone/[slug]/[tip]/page.tsx',
      'app/zone/[slug]/page.tsx',
      'app/zone/page.tsx',
      'components/guides/guide-pages.tsx',
      'components/ui/chart.tsx',
    ]
    expect(offenders(/dangerouslySetInnerHTML/, allowed)).toEqual([])
    // Every non-bootstrap use must go through the escaping helper or be
    // the chart's internal CSS-variable block.
    for (const { file, text } of FILES) {
      if (!text.includes('dangerouslySetInnerHTML')) continue
      if (file === 'app/layout.tsx' || file === 'components/ui/chart.tsx') continue
      expect(text, file).toContain('jsonLdScript(')
    }
  })

  it('every target="_blank" carries a rel (Phase 50 sweep)', () => {
    const missing: string[] = []
    for (const { file, text } of FILES) {
      for (const match of text.matchAll(/target="_blank"/g)) {
        const window = text.slice(match.index, match.index + 200)
        if (!window.includes('rel=')) missing.push(file)
      }
    }
    expect(missing).toEqual([])
  })

  it('no secret is exposed through a NEXT_PUBLIC_ name (Phase 50 sweep)', () => {
    expect(offenders(/NEXT_PUBLIC_[A-Z_]*(SECRET|SERVICE|PRIVATE|TOKEN)/)).toEqual([])
    expect(offenders(/\bsk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}/)).toEqual([])
  })

  it('every docs/*.md file is indexed in docs/README.md (Phase 50 sweep)', () => {
    const docsDir = path.join(process.cwd(), 'docs')
    const index = readFileSync(path.join(docsDir, 'README.md'), 'utf8')
    const unindexed = readdirSync(docsDir)
      .filter((entry) => entry.endsWith('.md') && entry !== 'README.md')
      .filter((entry) => !index.includes(entry))
    expect(unindexed).toEqual([])
  })

  it('.gitignore has no unanchored test/prompt pattern swallowing routes (Phase 50 sweep)', () => {
    // Bare `test` ignored src/app/api/agent-api/webhooks/[id]/test/route.ts,
    // which would have vanished from the Phase 41–50 push.
    const lines = readFileSync(path.join(process.cwd(), '.gitignore'), 'utf8')
      .split('\n')
      .map((line) => line.trim())
    expect(lines).not.toContain('test')
    expect(lines).not.toContain('prompt')
    expect(
      existsSync(
        path.join(SRC, 'app/api/agent-api/webhooks/[id]/test/route.ts'),
      ),
    ).toBe(true)
  })

  it('no unmeasured popularity labels (Phase 60 sweep)', () => {
    // Phase 51 relabelled owner-set "featured" honestly; the footer
    // shortcut list is static/editorial, so it must not claim measured
    // popularity either. (URL param `populare=1`, natural-search input
    // word and the demo `popularFor` field are not labels.)
    expect(
      offenders(/Căutări populare|Doar populare|oferte populare|Popular<|"Popular"/),
    ).toEqual([])
  })

  it('new public pages are in the sitemap, bearer pages are not (Phase 60 sweep)', () => {
    const seo = readFileSync(path.join(SRC, 'lib/seo.ts'), 'utf8')
    expect(seo).toContain("path: '/agenti/clasament'")
    expect(seo).toContain("path: '/reduceri-pret'")
    expect(seo).not.toContain('document-partajat')
    const share = readFileSync(
      path.join(SRC, 'app/document-partajat/[token]/page.tsx'),
      'utf8',
    )
    expect(share).toContain('index: false')
  })

  it('Phase 61-69 public pages are in the sitemap, account endpoints are not (Phase 70 sweep)', () => {
    const seo = readFileSync(path.join(SRC, 'lib/seo.ts'), 'utf8')
    expect(seo).toContain("path: '/indice-chirii'")
    expect(seo).toContain("path: '/transparenta-costuri'")
    expect(seo).not.toContain('data-export')
    expect(seo).not.toContain('deletion-request')
  })

  it('Phase 69 account routes stay authenticated, rate-limited, service-role-free (Phase 70 sweep)', () => {
    for (const rel of ['app/api/account/data-export/route.ts', 'app/api/account/deletion-request/route.ts']) {
      const text = readFileSync(path.join(SRC, rel), 'utf8')
      expect(text, rel).toContain('requireAuthenticatedAccount(')
      expect(text, rel).toContain('checkGlobalRateLimit(')
      expect(text, rel).not.toMatch(/SERVICE_ROLE|createServiceClient/)
      // No outbound fetch: nothing user-controlled can become an SSRF target.
      expect(text, rel).not.toMatch(/\bfetch\s*\(/)
    }
  })

  it('no stub handlers pretending to do the work (Phase 30 sweep)', () => {
    // The unreachable appointment-workspace feature shipped a
    // console.log "simulate uploading" handler; deleted in Phase 30.
    expect(existsSync(path.join(SRC, 'features/appointment-workspace'))).toBe(false)
    expect(offenders(/simulate uploading|In a real app, this would/i)).toEqual([])
    expect(offenders(/console\.log\(/)).toEqual([])
  })
})

describe('demo virtual tour guard', () => {
  const base = {
    slug: 'studio-unirii',
    status: 'PUBLISHED',
    virtualTour: null,
  } as unknown as Property

  it('attaches only to demo listings', () => {
    const demo = withDemoVirtualTour({ ...base, isDemo: true } as Property)
    expect(demo.virtualTour?.isDemo).toBe(true)
    const real = withDemoVirtualTour({ ...base, isDemo: false } as Property)
    expect(real.virtualTour).toBeNull()
    const unflagged = withDemoVirtualTour(base)
    expect(unflagged.virtualTour).toBeNull()
  })
})
