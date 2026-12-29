import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Bundle guards (Phase 19). Heavy libraries must stay out of the shell
 * and load on demand:
 * - pdf-lib/@pdf-lib/fontkit: only via dynamic import at generation time
 * - recharts: only market-analytics + ui/chart, itself dynamically loaded
 * - leaflet: type-only static imports + dynamic import('leaflet')
 * Static-import checks only; chunk sizes are measured from build output
 * in PHASE19.md, not asserted here (hashes/sizes drift legitimately).
 */

const SRC = path.join(process.cwd(), 'src')
const read = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry) ? [full] : []
  })
}

const staticImport = (source: string, mod: string) =>
  new RegExp(`^import\\s+(?!type\\b)[^'"]*from\\s+['"]${mod}['"]`, 'm').test(source)

describe('bundle guards', () => {
  it('shell files statically import no heavy library', () => {
    for (const rel of ['components/platform-app.tsx', 'app/layout.tsx', 'views/acasa-page.tsx']) {
      const source = read(rel)
      for (const mod of ['recharts', 'leaflet', 'pdf-lib', '@pdf-lib/fontkit']) {
        expect(staticImport(source, mod), `${rel} imports ${mod}`).toBe(false)
      }
    }
  })

  it('pdf generation loads pdf-lib dynamically, never statically outside pdf.ts', () => {
    for (const file of sourceFiles(SRC)) {
      if (file.endsWith(path.join('documents', 'pdf.ts'))) continue
      const source = readFileSync(file, 'utf8')
      expect(staticImport(source, 'pdf-lib'), file).toBe(false)
      expect(source, file).not.toMatch(/^import\s+.*from\s+['"]@\/lib\/documents\/pdf['"]/m)
    }
    expect(read('lib/viewing-legal-documents.ts')).toContain("await import('@/lib/documents/pdf')")
  })

  it('recharts is confined to market-analytics and ui/chart, loaded dynamically', () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => staticImport(readFileSync(file, 'utf8'), 'recharts'))
      .map((file) => path.relative(SRC, file))
    expect(offenders.sort()).toEqual(['components/features/market-analytics.tsx', 'components/ui/chart.tsx'])
    const analiza = read('views/analiza-page.tsx')
    expect(analiza).not.toMatch(/^import\s+.*market-analytics/m)
    expect(analiza).toContain("dynamic(\n  () => import('@/components/features/market-analytics')")
  })

  it('leaflet JS is dynamic-import only (type imports and CSS aside)', () => {
    for (const file of sourceFiles(SRC)) {
      const source = readFileSync(file, 'utf8')
      expect(staticImport(source, 'leaflet'), file).toBe(false)
    }
  })
})
