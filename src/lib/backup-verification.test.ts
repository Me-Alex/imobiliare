import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  REQUIRED_BACKUP_STORES,
  verifyBackupManifest,
} from './backup-verification'

const root = path.join(__dirname, '..', '..')
const NOW = new Date('2026-12-31T12:00:00Z')
const HASH = 'a'.repeat(64)

function goodManifest() {
  return {
    createdAt: '2026-12-30T12:00:00Z',
    migrationQueueApplied: 0,
    stores: Object.fromEntries(
      REQUIRED_BACKUP_STORES.map((store) => [
        store,
        { file: `${store}.sql`, bytes: 1024, sha256: HASH },
      ]),
    ),
  }
}

describe('verifyBackupManifest (Phase 98)', () => {
  it('complete fresh manifest passes with age', () => {
    const result = verifyBackupManifest(goodManifest(), NOW, 0)
    expect(result.ok).toBe(true)
    expect(result.ageDays).toBe(1)
    expect(result.problems).toEqual([])
  })
  it('missing store, empty export and bad hash are problems', () => {
    const manifest = goodManifest()
    delete (manifest.stores as Record<string, unknown>)['cloudflare-d1']
    manifest.stores['supabase-postgres']!.bytes = 0
    manifest.stores['supabase-storage']!.sha256 = 'nope'
    const result = verifyBackupManifest(manifest, NOW)
    expect(result.ok).toBe(false)
    expect(result.problems.join(' ')).toContain('missing store export: cloudflare-d1')
    expect(result.problems.join(' ')).toContain('empty export')
    expect(result.problems.join(' ')).toContain('sha256')
  })
  it('secret-bearing file names are rejected', () => {
    const manifest = goodManifest()
    manifest.stores['supabase-postgres']!.file = 'service-role-secret.sql'
    expect(verifyBackupManifest(manifest, NOW).ok).toBe(false)
  })
  it('stale export and migration-count mismatch warn, not fail', () => {
    const manifest = goodManifest()
    manifest.createdAt = '2026-12-01T12:00:00Z'
    const result = verifyBackupManifest(manifest, NOW, 33)
    expect(result.ok).toBe(true)
    expect(result.warnings.join(' ')).toContain('stale')
    expect(result.warnings.join(' ')).toContain('migrationQueueApplied=0')
  })
  it('future or unparseable createdAt fails', () => {
    const manifest = goodManifest()
    manifest.createdAt = '2027-01-05T12:00:00Z'
    expect(verifyBackupManifest(manifest, NOW).ok).toBe(false)
    manifest.createdAt = 'not-a-date'
    expect(verifyBackupManifest(manifest, NOW).ok).toBe(false)
  })
  it('runbook exists, is indexed, and claims no drill', () => {
    const runbook = readFileSync(path.join(root, 'docs/backup-restore-runbook.md'), 'utf8')
    expect(runbook).toContain('NOT been drilled')
    expect(runbook).toContain('check:backup')
    const index = readFileSync(path.join(root, 'docs/README.md'), 'utf8')
    expect(index).toContain('backup-restore-runbook.md')
    const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>
    }
    expect(pkg.scripts['check:backup']).toContain('verify-backup')
  })
})
