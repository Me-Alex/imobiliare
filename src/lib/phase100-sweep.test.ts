import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MIGRATION_QUEUE } from './migration-queue'

const root = path.join(__dirname, '..', '..')
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8')

/**
 * Phase 100 retrospective sweep guards over Phases 71–99: fake-surface,
 * authz and security claims made in that batch stay pinned.
 */
describe('phase 100 sweep: honesty claims stay pinned', () => {
  it('preparation phases still say prepared/not-done, not done', () => {
    expect(read('docs/backup-restore-runbook.md')).toContain('NOT been drilled')
    expect(read('docs/uptime-cost-monitoring.md')).toContain('No external monitor has been')
    expect(read('docs/retention-notifications.md')).toContain('NOT applied')
    expect(read('docs/abuse-quotas.md')).toContain('not identity verification')
  })

  it('no uptime percentage or cost figure is displayed in app code', () => {
    const admin = read('src/views/admin-page.tsx')
    expect(admin).not.toMatch(/uptime[^<]{0,40}%/i)
    expect(read('docs/uptime-cost-monitoring.md')).toContain('No cost figure is displayed in-app')
  })

  it('workflow files are the carried diffs locally, or main versions in CI', () => {
    // The GitHub App cannot push .github/workflows/*, so the carried diffs
    // exist only in the local clone; CI checks out main's workflow files.
    // Accept exactly one of those two known states per file — anything else
    // means a workflow changed without updating this guard.
    const md5 = (rel: string) =>
      createHash('md5').update(readFileSync(path.join(root, rel))).digest('hex')
    expect([
      'ad1121596c94a27c91cb0675cd5b73f2', // carried ci.yml (local only)
      'bca4a1c93d84b4feeffd3769a57419d8', // ci.yml on main (CI checkout)
    ]).toContain(md5('.github/workflows/ci.yml'))
    expect([
      'f15509acec81e4f00887851e9824bcc6', // carried deploy-cloudflare.yml (local only)
      '03863f3fc8e32a26a3cb4d5529decd46',
      '9b276b1d4ef6071342fa9044aa2445e3', // deploy-cloudflare.yml on main (CI checkout)
    ]).toContain(md5('.github/workflows/deploy-cloudflare.yml'))
  })
})

describe('phase 100 sweep: authz on 96–99 surfaces', () => {
  it('new quota sites sit behind authenticated accounts', () => {
    for (const file of [
      'src/app/api/agent-reviews/route.ts',
      'src/app/api/deals/messages/notify/route.ts',
      'src/app/api/deals/offers/notify/route.ts',
    ]) {
      const src = read(file)
      const authAt = src.indexOf('requireAuthenticatedAccount(request)')
      const quotaAt = src.indexOf('quotaOptions(')
      expect(authAt, file).toBeGreaterThan(-1)
      expect(quotaAt, file).toBeGreaterThan(authAt)
    }
  })

  it('moderation signals are admin-only; health probes are admin-only', () => {
    expect(read('src/app/api/admin/listing-reports/route.ts')).toContain('requireAdmin(request)')
    const health = read('src/app/api/health/route.ts')
    expect(health).not.toContain('probeSupabase')
    expect(health).not.toContain('probeD1')
    expect(read('src/app/api/admin/dashboard/route.ts')).toContain('requireAdmin')
  })

  it('quiet-hours RPC is a boolean oracle with locked-down grants', () => {
    const sql = read('supabase/migrations/20261231060000_quiet_hours.sql')
    expect(sql).toContain('security definer')
    expect(sql).toContain('revoke all on function public.notification_quiet_hours(text) from public')
    expect(sql).not.toMatch(/select \*/i)
  })
})

describe('phase 100 sweep: docs + migration queue', () => {
  it('every docs/*.md is indexed in docs/README.md', () => {
    const index = read('docs/README.md')
    const docs = readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md'))
    for (const doc of docs) {
      if (doc === 'README.md') continue
      expect(index, doc).toContain(`(${doc})`)
    }
  })

  it('migration queue is 42, ending with the latest phase, doc parity', () => {
    expect(MIGRATION_QUEUE).toHaveLength(42)
    expect(MIGRATION_QUEUE[41]?.file).toBe('20270101090000_duplicate_merge.sql')
    const doc = read('docs/migrations-apply.md')
    for (const queued of MIGRATION_QUEUE) {
      expect(doc, queued.file).toContain(queued.file)
    }
  })

  it('new phase docs carry no secret-looking values', () => {
    for (const doc of [
      'docs/retention-notifications.md',
      'docs/abuse-quotas.md',
      'docs/backup-restore-runbook.md',
      'docs/uptime-cost-monitoring.md',
    ]) {
      const src = read(doc)
      expect(src, doc).not.toMatch(/sb_secret|service_role[_-]?key\s*[:=]\s*\S|BEGIN [A-Z ]*PRIVATE KEY/)
    }
  })
})
