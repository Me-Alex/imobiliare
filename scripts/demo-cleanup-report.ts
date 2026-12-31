/**
 * Offline demo-cleanup dry-run report (Phase 73).
 * Run: bun run report:demo-cleanup -- <export.json>
 *
 * Input: a JSON array of property rows exported by the operator (e.g.
 * Supabase table editor / SQL `select …` export) with any of
 * id, slug, title, description, cover_image_url, gallery_urls,
 * created_at, status. The tool reads only that local file: it never
 * connects to a database, never deletes, and refuses apply/delete
 * flags outright. The actual cleanup stays manual SQL
 * (supabase/manual/demo-cleanup.sql, docs/demo-cleanup.md).
 */
import { readFileSync } from 'node:fs'
import {
  buildDemoCleanupReport,
  formatDemoCleanupReport,
  type DemoCleanupRow,
} from '../src/lib/demo-cleanup-report'

const args = process.argv.slice(2)
const forbidden = args.filter((arg) => /^--(apply|delete|commit|force)/.test(arg))
if (forbidden.length > 0) {
  console.error(
    `Refusing ${forbidden.join(', ')}: this tool is a dry-run report only. Deletion is manual SQL with a ROLLBACK default (docs/demo-cleanup.md).`,
  )
  process.exit(2)
}

const file = args.find((arg) => !arg.startsWith('--'))
if (!file) {
  console.error('Usage: bun run report:demo-cleanup -- <export.json>')
  process.exit(2)
}

let parsed: unknown
try {
  parsed = JSON.parse(readFileSync(file, 'utf8'))
} catch {
  console.error(`Could not read/parse ${file} as JSON.`)
  process.exit(2)
}
if (!Array.isArray(parsed)) {
  console.error('Export must be a JSON array of property rows.')
  process.exit(2)
}

console.log(formatDemoCleanupReport(buildDemoCleanupReport(parsed as DemoCleanupRow[])))
