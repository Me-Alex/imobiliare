/**
 * Backup manifest verifier CLI (Phase 98).
 * Run: bun run check:backup -- path/to/manifest.json [--applied N]
 *
 * Reads only the manifest file given. Connects to nothing, applies
 * nothing, and a green result does NOT mean a restore was drilled —
 * see docs/backup-restore-runbook.md.
 */
import { readFileSync } from 'node:fs'
import { verifyBackupManifest } from '../src/lib/backup-verification'

const args = process.argv.slice(2)
const manifestPath = args.find((arg) => !arg.startsWith('--'))
const appliedIndex = args.indexOf('--applied')
const expectedApplied =
  appliedIndex >= 0 ? Number(args[appliedIndex + 1]) : undefined

if (!manifestPath) {
  console.error('Usage: bun run check:backup -- path/to/manifest.json [--applied N]')
  process.exit(2)
}

let manifest: unknown
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
} catch (error) {
  console.error(`Cannot read/parse manifest: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
}

const result = verifyBackupManifest(
  manifest,
  new Date(),
  Number.isFinite(expectedApplied) ? expectedApplied : undefined,
)
for (const warning of result.warnings) console.log(`warning: ${warning}`)
for (const problem of result.problems) console.error(`problem: ${problem}`)
console.log(
  result.ok
    ? `Manifest complete and self-consistent (age ${result.ageDays} day(s)). This verifies the export manifest only — no restore was performed or drilled.`
    : 'Manifest verification FAILED. Do not treat this export as a usable backup.',
)
process.exit(result.ok ? 0 : 1)
