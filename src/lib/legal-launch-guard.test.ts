import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Phase 75 honesty guard: /termeni and /confidentialitate are labelled
 * DEMO drafts with [DE COMPLETAT] placeholders and noindex until real
 * legal facts/text are supplied (docs/legal-launch.md). This test pins
 * that state so it cannot be quietly "finished" with invented company
 * data; landing approved text must update this test in the same change.
 */
const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), 'utf8')

describe('legal launch draft state (Phase 75)', () => {
  it.each([
    ['src/app/termeni/page.tsx', 10],
    ['src/app/confidentialitate/page.tsx', 8],
  ])('%s stays a noindex DEMO draft with placeholders', (rel, minPlaceholders) => {
    const page = read(rel)
    expect(page).toContain('index: false')
    expect(page).toContain('DEMO')
    const placeholders = page.match(/\[DE COMPLETAT/g) ?? []
    expect(placeholders.length).toBeGreaterThanOrEqual(minPlaceholders)
  })

  it('legal drafts stay out of the sitemap until finished', () => {
    const seo = read('src/lib/seo.ts')
    expect(seo).not.toContain("path: '/termeni'")
    expect(seo).not.toContain("path: '/confidentialitate'")
  })

  it('contact address surfaces match the verification inventory', () => {
    const surfaces = [
      'src/components/layout/site-footer.tsx',
      'src/views/contact-page.tsx',
      'src/views/property-page.tsx',
      'src/app/api/geocode/route.ts',
      'src/app/api/commute/route.ts',
    ]
    for (const rel of surfaces) {
      expect(read(rel), rel).toContain('contact@hqsimobiliare.ro')
    }
    const doc = read('docs/legal-launch.md')
    for (const rel of surfaces) expect(doc, rel).toContain(rel)
    expect(doc).toContain('unverified')
  })
})
