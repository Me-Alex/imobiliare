import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MIGRATION_QUEUE, validateMigrationQueue } from './migration-queue'

const MIGRATIONS_DIR = path.join(process.cwd(), 'supabase/migrations')

function diskFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => ({ name, content: readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8') }))
}

describe('migration queue (Phase 72)', () => {
  it('manifest holds exactly the 42 queued migrations, strictly ordered', () => {
    expect(MIGRATION_QUEUE).toHaveLength(42)
    const stamps = MIGRATION_QUEUE.map((queued) => queued.file.slice(0, 14))
    expect([...stamps].sort()).toEqual(stamps)
    expect(new Set(stamps).size).toBe(42)
    for (const queued of MIGRATION_QUEUE) {
      expect(queued.summary.length).toBeGreaterThan(0)
      expect(queued.smoke.length).toBeGreaterThan(0)
    }
  })

  it('on-disk queue validates clean (present, idempotent-marked, non-destructive)', () => {
    expect(validateMigrationQueue(diskFiles())).toEqual([])
  })

  it('flags a missing file, a destructive statement and an unlisted queued file', () => {
    const files = diskFiles().filter(
      (file) => file.name !== '20261228120000_property_trust_fields.sql',
    )
    files.push({ name: '20261231999999_unlisted.sql', content: 'create table x (id int);' })
    const problems = validateMigrationQueue(files)
    expect(problems.some((p) => p.includes('20261228120000') && p.includes('missing'))).toBe(true)
    expect(problems.some((p) => p.includes('20261231999999') && p.includes('not in the manifest'))).toBe(true)

    const destructive = diskFiles().map((file) =>
      file.name === '20261228130000_property_price_history.sql'
        ? { ...file, content: `${file.content}\ndelete from public.properties;\n` }
        : file,
    )
    expect(
      validateMigrationQueue(destructive).some((p) => p.includes('destructive')),
    ).toBe(true)
  })

  it('apply runbook lists every queued file in manifest order', () => {
    const doc = readFileSync(path.join(process.cwd(), 'docs/migrations-apply.md'), 'utf8')
    let cursor = -1
    for (const queued of MIGRATION_QUEUE) {
      const at = doc.indexOf(queued.file)
      expect(at, queued.file).toBeGreaterThan(cursor)
      cursor = at
    }
    expect(doc).toContain('NOT applied')
  })
})
