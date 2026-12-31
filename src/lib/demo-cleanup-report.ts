/**
 * Demo-cleanup dry-run report (Phase 73).
 *
 * Classifies exported property rows exactly the way the manual SQL in
 * supabase/manual/demo-cleanup.sql would treat them, so the operator
 * can review the blast radius offline before opening the SQL editor.
 * This module never connects to a database and deletes nothing;
 * suspected ≠ confirmed demo (docs/demo-cleanup.md).
 *
 * Two marker sets, deliberately kept distinct:
 * - `reasons`: the app heuristic (src/lib/demo-detection.ts), used by
 *   Admin and section A of the SQL.
 * - `sqlStrong`: the narrower section-B delete criteria (demo slug,
 *   or 'demonstrativ' text + Unsplash photos). The app heuristic also
 *   flags 'demo —'/'(demo)' text, which section B does NOT delete on;
 *   those rows surface here as weak so the report never overstates
 *   what the SQL would remove.
 */
import {
  DEMO_CATALOGUE_SLUGS,
  suspectedDemoReasons,
  type DemoSuspectInput,
} from './demo-detection'

export interface DemoCleanupRow extends DemoSuspectInput {
  id?: string | null
  status?: string | null
}

export type DemoCleanupClass = 'strong' | 'weak' | 'clean'

export interface ClassifiedRow {
  id: string | null
  slug: string | null
  classification: DemoCleanupClass
  reasons: string[]
  /** True when section B of demo-cleanup.sql would delete this row. */
  sqlStrong: boolean
}

export interface DemoCleanupReport {
  total: number
  strong: number
  weak: number
  clean: number
  rows: ClassifiedRow[]
}

/** Section-B criteria of supabase/manual/demo-cleanup.sql, verbatim logic. */
export function isSqlStrongDemo(row: DemoCleanupRow): boolean {
  if (row.slug && (DEMO_CATALOGUE_SLUGS as readonly string[]).includes(row.slug)) {
    return true
  }
  const text = `${row.title ?? ''} ${row.description ?? ''}`.toLowerCase()
  const gallery = Array.isArray(row.gallery_urls)
    ? row.gallery_urls.join(' ')
    : (row.gallery_urls ?? '')
  const images = `${row.cover_image_url ?? ''} ${gallery}`
  return text.includes('demonstrativ') && images.includes('images.unsplash.com')
}

export function classifyDemoRow(row: DemoCleanupRow): ClassifiedRow {
  const reasons = suspectedDemoReasons(row)
  const sqlStrong = isSqlStrongDemo(row)
  return {
    id: row.id ?? null,
    slug: row.slug ?? null,
    classification: sqlStrong ? 'strong' : reasons.length > 0 ? 'weak' : 'clean',
    reasons,
    sqlStrong,
  }
}

export function buildDemoCleanupReport(rows: DemoCleanupRow[]): DemoCleanupReport {
  const classified = rows.map(classifyDemoRow)
  return {
    total: classified.length,
    strong: classified.filter((row) => row.classification === 'strong').length,
    weak: classified.filter((row) => row.classification === 'weak').length,
    clean: classified.filter((row) => row.classification === 'clean').length,
    rows: classified,
  }
}

/** Human-readable dry-run summary. Ids/slugs/reasons only, no row content. */
export function formatDemoCleanupReport(report: DemoCleanupReport): string {
  const lines = [
    'Demo-cleanup DRY RUN (offline report; nothing was deleted or contacted)',
    `rows=${report.total} strong(section B would delete)=${report.strong} weak(manual review)=${report.weak} clean=${report.clean}`,
  ]
  for (const row of report.rows) {
    if (row.classification === 'clean') continue
    lines.push(
      `${row.classification.padEnd(6)} id=${row.id ?? '?'} slug=${row.slug ?? '?'} motive=${row.reasons.join('; ')}`,
    )
  }
  lines.push(
    'Next: docs/demo-cleanup.md — backup, section A in the SQL editor, eyeball every row, section B stays ROLLBACK until each returned row is confirmed demo.',
  )
  return lines.join('\n')
}
