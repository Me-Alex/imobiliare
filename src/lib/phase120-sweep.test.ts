import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MIGRATION_QUEUE } from './migration-queue'
import { SEARCH_SYNONYMS } from './search-relevance'
import { responsiveImageAttrs } from './responsive-image'

const root = path.join(__dirname, '..', '..')
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8')

/**
 * Phase 120 final sweep over Phases 101–119: fake-surface, authz and
 * security claims from this batch stay pinned.
 */
describe('phase 120 sweep: merge execution safety (117)', () => {
  it('route is admin-gated, dry-run by default, honest pre-migration', () => {
    const route = read('src/app/api/admin/duplicate-merge/route.ts')
    expect(route.indexOf('requireAdmin(request)')).toBeGreaterThan(-1)
    expect(route.indexOf('requireAdmin(request)'))
      .toBeLessThan(route.indexOf("rpc('merge_duplicate_property'"))
    expect(route).toContain('migration_pending')
    expect(read('src/lib/duplicate-merge.ts')).toContain('dryRun = raw.dryRun !== false')
  })

  it('RPC archives, never hard-deletes the listing, audit counts only', () => {
    const sql = read('supabase/migrations/20270101090000_duplicate_merge.sql')
    expect(sql).toContain("status = 'ARCHIVED'")
    expect(sql).not.toMatch(/delete\s+from\s+public\.properties/i)
    expect(sql).toContain('DUPLICATE_MERGED')
    expect(sql).toContain('alreadyMerged')
    expect(sql).toContain('revoke all on function public.merge_duplicate_property')
    // Reason is stored on the row, not in the audit details object.
    const auditBlock = sql.slice(sql.indexOf('insert into public.admin_audit_log'))
    expect(auditBlock).not.toContain('v_reason')
  })
})

describe('phase 120 sweep: no fake CDN, no hidden ranking (118–119)', () => {
  it('Supabase variants are operator-gated; originals by default', () => {
    const supabase = 'https://abc.supabase.co/storage/v1/object/public/listing-photos/a.jpg'
    expect(responsiveImageAttrs(supabase, 'card', { transformsEnabled: false }).srcSet)
      .toBeUndefined()
    expect(read('src/lib/responsive-image.ts'))
      .toContain('NEXT_PUBLIC_SUPABASE_IMAGE_TRANSFORMS')
    expect(read('docs/performance.md')).toContain('No byte saving is claimed')
  })

  it('relevance is opt-in and synonyms are an exported, finite map', () => {
    expect(SEARCH_SYNONYMS.length).toBeGreaterThan(5)
    expect(SEARCH_SYNONYMS.length).toBeLessThan(30)
    const route = read('src/app/api/properties/route.ts')
    expect(route).toContain("normalizeCatalogSort(sort) === 'relevance' && query")
    expect(read('src/lib/search-ranking.ts')).toContain('nu influențează ordinea')
  })
})

describe('phase 120 sweep: batch honesty (101–119)', () => {
  it('preparation/not-sent claims from this batch stay stated', () => {
    expect(read('docs/PHASE113-116.md')).toContain('nothing was')
    expect(read('src/lib/mortgage-handoff-consent.ts')).toContain('has no lender')
    expect(read('docs/PHASE117-120.md')).toContain('NOT applied')
    expect(read('docs/migrations-apply.md')).toContain('NOT applied')
  })

  it('migration queue is 42, doc parity, every docs/*.md indexed', () => {
    expect(MIGRATION_QUEUE).toHaveLength(42)
    expect(MIGRATION_QUEUE[41]?.file).toBe('20270101090000_duplicate_merge.sql')
    const apply = read('docs/migrations-apply.md')
    for (const queued of MIGRATION_QUEUE) expect(apply, queued.file).toContain(queued.file)
    const index = read('docs/README.md')
    for (const doc of readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md'))) {
      if (doc === 'README.md') continue
      expect(index, doc).toContain(`(${doc})`)
    }
  })

  it('workflow files are the carried diffs locally, or main versions in CI', () => {
    const md5 = (rel: string) =>
      createHash('md5').update(readFileSync(path.join(root, rel))).digest('hex')
    expect([
      'ad1121596c94a27c91cb0675cd5b73f2',
      'bca4a1c93d84b4feeffd3769a57419d8',
    ]).toContain(md5('.github/workflows/ci.yml'))
    expect([
      'f15509acec81e4f00887851e9824bcc6',
      '03863f3fc8e32a26a3cb4d5529decd46',
      '9b276b1d4ef6071342fa9044aa2445e3',
    ]).toContain(md5('.github/workflows/deploy-cloudflare.yml'))
  })

  it('new surfaces carry no secret-looking values', () => {
    for (const file of [
      'src/lib/duplicate-merge.ts',
      'src/lib/responsive-image.ts',
      'src/lib/search-relevance.ts',
      'src/app/api/admin/duplicate-merge/route.ts',
      'supabase/migrations/20270101090000_duplicate_merge.sql',
      'docs/PHASE117-120.md',
    ]) {
      expect(read(file), file)
        .not.toMatch(/sb_secret|service_role[_-]?key\s*[:=]\s*\S|BEGIN [A-Z ]*PRIVATE KEY/)
    }
  })
})
