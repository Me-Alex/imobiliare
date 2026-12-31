/**
 * Migration queue validator + apply pack printer (Phase 72).
 * Run: bun run check:migrations [--pack]
 *
 * Reads supabase/migrations/ from disk only. It never connects to a
 * database and applies nothing: applying the 33 queued migrations is a
 * manual user action (docs/migrations-apply.md). --pack additionally
 * prints each file's sha256 so the user can confirm the SQL they paste
 * into the Supabase editor is byte-identical to the reviewed file.
 */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MIGRATION_QUEUE, validateMigrationQueue } from '../src/lib/migration-queue'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'supabase/migrations')
const files = readdirSync(dir)
  .filter((name) => name.endsWith('.sql'))
  .map((name) => ({ name, content: readFileSync(path.join(dir, name), 'utf8') }))

const problems = validateMigrationQueue(files)
const showPack = process.argv.includes('--pack')

console.log(`Queued migrations: ${MIGRATION_QUEUE.length} (prepared, NOT applied)`)
for (const [index, queued] of MIGRATION_QUEUE.entries()) {
  const content = files.find((file) => file.name === queued.file)?.content
  const hash =
    showPack && content !== undefined
      ? ` sha256=${createHash('sha256').update(content).digest('hex')}`
      : ''
  console.log(`${String(index + 1).padStart(2)}. ${queued.file} — ${queued.summary}${hash}`)
  if (showPack) console.log(`    smoke: ${queued.smoke}`)
}

if (problems.length > 0) {
  console.error('\nQueue problems:')
  for (const problem of problems) console.error(`- ${problem}`)
  process.exit(1)
}
console.log('\nQueue valid: all files present, strictly ordered, idempotency-marked, no top-level destructive statements.')
console.log('Apply manually in this order per docs/migrations-apply.md. This script applied nothing.')
