/**
 * Backup export verification (Phase 98, drill preparation).
 *
 * Pure checker for a backup manifest the owner produces alongside an
 * export (docs/backup-restore-runbook.md). It never connects to a
 * database, never reads secret values, and a green result means
 * "the manifest is complete and self-consistent" — NOT that a
 * restore has been drilled. No restore drill on the real database
 * has been performed; the runbook is preparation only.
 *
 * Manifest shape (JSON):
 * {
 *   "createdAt": "2026-12-31T00:00:00Z",
 *   "migrationQueueApplied": 0,        // how many queued migrations the DB has
 *   "stores": {
 *     "supabase-postgres": { "file": "db.sql", "bytes": 123, "sha256": "…" },
 *     "supabase-storage":  { "file": "storage.tar", "bytes": 123, "sha256": "…" },
 *     "cloudflare-d1":     { "file": "d1.sql", "bytes": 123, "sha256": "…" }
 *   }
 * }
 */

export const REQUIRED_BACKUP_STORES = [
  'supabase-postgres',
  'supabase-storage',
  'cloudflare-d1',
] as const
export type BackupStore = (typeof REQUIRED_BACKUP_STORES)[number]

export interface BackupStoreEntry {
  file: string
  bytes: number
  sha256: string
}

export interface BackupManifest {
  createdAt: string
  migrationQueueApplied?: number
  stores: Partial<Record<BackupStore, BackupStoreEntry>>
}

export interface BackupVerification {
  ok: boolean
  problems: string[]
  warnings: string[]
  /** Age of the export in days, null when createdAt is unparseable. */
  ageDays: number | null
}

const SHA256 = /^[0-9a-f]{64}$/i
const SECRET_LIKE = /(service[_-]?role|secret|password|private[_-]?key|\.env)/i
export const BACKUP_STALE_DAYS = 7

export function verifyBackupManifest(
  manifest: unknown,
  now: Date,
  expectedMigrationQueueApplied?: number,
): BackupVerification {
  const problems: string[] = []
  const warnings: string[] = []

  if (!manifest || typeof manifest !== 'object') {
    return { ok: false, problems: ['manifest is not an object'], warnings, ageDays: null }
  }
  const m = manifest as Partial<BackupManifest>

  let ageDays: number | null = null
  const created = typeof m.createdAt === 'string' ? Date.parse(m.createdAt) : NaN
  if (Number.isNaN(created)) {
    problems.push('createdAt missing or unparseable')
  } else {
    ageDays = Math.floor((now.getTime() - created) / 86_400_000)
    if (ageDays < 0) problems.push('createdAt is in the future')
    else if (ageDays > BACKUP_STALE_DAYS) {
      warnings.push(`export is ${ageDays} days old (stale beyond ${BACKUP_STALE_DAYS} days)`)
    }
  }

  if (
    expectedMigrationQueueApplied !== undefined &&
    m.migrationQueueApplied !== expectedMigrationQueueApplied
  ) {
    warnings.push(
      `manifest records migrationQueueApplied=${m.migrationQueueApplied ?? 'absent'}, expected ${expectedMigrationQueueApplied} — restore target must match`,
    )
  }

  const stores = (m.stores ?? {}) as Record<string, unknown>
  for (const store of REQUIRED_BACKUP_STORES) {
    const entry = stores[store] as Partial<BackupStoreEntry> | undefined
    if (!entry || typeof entry !== 'object') {
      problems.push(`missing store export: ${store}`)
      continue
    }
    if (typeof entry.file !== 'string' || entry.file.length === 0) {
      problems.push(`${store}: file name missing`)
    } else if (SECRET_LIKE.test(entry.file)) {
      problems.push(`${store}: file name looks secret-bearing (${entry.file}) — secrets are re-entered from the vault, never backed up in the export`)
    }
    if (typeof entry.bytes !== 'number' || entry.bytes <= 0) {
      problems.push(`${store}: bytes must be a positive number (empty export?)`)
    }
    if (typeof entry.sha256 !== 'string' || !SHA256.test(entry.sha256)) {
      problems.push(`${store}: sha256 missing or malformed`)
    }
  }
  for (const key of Object.keys(stores)) {
    if (!(REQUIRED_BACKUP_STORES as readonly string[]).includes(key)) {
      warnings.push(`unknown store in manifest: ${key} (not in the runbook inventory)`)
    }
  }

  return { ok: problems.length === 0, problems, warnings, ageDays }
}
