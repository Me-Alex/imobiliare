import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEMO_CATALOGUE_SLUGS } from './demo-detection'
import {
  buildDemoCleanupReport,
  classifyDemoRow,
  formatDemoCleanupReport,
  isSqlStrongDemo,
} from './demo-cleanup-report'

describe('demo-cleanup dry-run report (Phase 73)', () => {
  it('classifies strong exactly like SQL section B', () => {
    expect(classifyDemoRow({ slug: 'studio-unirii' }).classification).toBe('strong')
    expect(
      classifyDemoRow({
        title: 'Apartament demonstrativ',
        cover_image_url: 'https://images.unsplash.com/photo-1',
      }).classification,
    ).toBe('strong')
  })

  it('keeps weak markers weak: stock photo only, old row, demo text alone', () => {
    expect(
      classifyDemoRow({ cover_image_url: 'https://images.unsplash.com/photo-1' })
        .classification,
    ).toBe('weak')
    expect(classifyDemoRow({ created_at: '2024-06-01T00:00:00Z' }).classification).toBe('weak')
    expect(classifyDemoRow({ title: 'Apartament demonstrativ' }).classification).toBe('weak')
  })

  it('app-only demo text markers never become sqlStrong (report cannot overstate section B)', () => {
    const row = {
      title: 'Apartament (demo)',
      cover_image_url: 'https://images.unsplash.com/photo-1',
    }
    expect(isSqlStrongDemo(row)).toBe(false)
    expect(classifyDemoRow(row).classification).toBe('weak')
  })

  it('summarises counts and formats ids/slugs/reasons only', () => {
    const report = buildDemoCleanupReport([
      { id: '1', slug: 'studio-unirii', title: 'Secret title text' },
      { id: '2', slug: 'real-listing', created_at: '2024-01-01T00:00:00Z' },
      { id: '3', slug: 'another-real', created_at: '2026-01-01T00:00:00Z' },
    ])
    expect(report).toMatchObject({ total: 3, strong: 1, weak: 1, clean: 1 })
    const text = formatDemoCleanupReport(report)
    expect(text).toContain('DRY RUN')
    expect(text).toContain('studio-unirii')
    expect(text).not.toContain('Secret title text')
    expect(text).not.toContain('another-real')
  })

  it('manual SQL stays guarded: all demo slugs, ROLLBACK default, no COMMIT statement', () => {
    const sql = readFileSync(
      path.join(process.cwd(), 'supabase/manual/demo-cleanup.sql'),
      'utf8',
    )
    for (const slug of DEMO_CATALOGUE_SLUGS) expect(sql).toContain(slug)
    expect(sql).toMatch(/^rollback;/m)
    expect(sql).not.toMatch(/^commit;/m)
    // Section A2 counts + concrete deal-rooms blocker query (Phase 73).
    expect(sql).toContain('strong_section_b_would_delete')
    expect(sql).toContain('join public.properties p on p.id = dr.property_id')
  })
})
