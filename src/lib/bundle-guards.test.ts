import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BUNDLE_BUDGETS, evaluateBundleBudgets, type BundleMeasurements } from './bundle-budgets'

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

describe('bundle budgets (Phase 68)', () => {
  const withinBudget = (): BundleMeasurements => ({
    routes: Object.fromEntries(Object.entries(BUNDLE_BUDGETS.routes).map(([route, budget]) => [route, budget - 1])),
    totalJsBytes: BUNDLE_BUDGETS.totalJsBytes - 1,
    largestChunkBytes: BUNDLE_BUDGETS.largestChunkBytes - 1,
  })

  it('passes at the measured sizes the budgets were set from', () => {
    // Measured 2026-12-31 from compiled .next output (see PHASE68.md).
    expect(evaluateBundleBudgets({
      routes: { '/': 863323, '/admin': 864239, '/agenti/[slug]': 369667, '/proprietati/[slug]': 369021, '/ghiduri': 361109 },
      totalJsBytes: 6238237,
      largestChunkBytes: 709092,
    })).toEqual([])
    expect(evaluateBundleBudgets(withinBudget())).toEqual([])
  })

  it('fails on a route regression and on a missing route measurement', () => {
    const regressed = withinBudget()
    const agentBudget = BUNDLE_BUDGETS.routes['/agenti/[slug]'] ?? 0
    regressed.routes['/agenti/[slug]'] = agentBudget + 300000
    const violations = evaluateBundleBudgets(regressed)
    expect(violations).toHaveLength(1)
    expect(violations[0]?.scope).toBe('/agenti/[slug]')
    expect(violations[0]?.overByBytes).toBe(300000)

    const missing = withinBudget()
    delete missing.routes['/ghiduri']
    expect(evaluateBundleBudgets(missing).map((v) => v.scope)).toEqual(['/ghiduri'])
  })

  it('fails when total JS or the largest chunk outgrows its budget', () => {
    const grown = withinBudget()
    grown.totalJsBytes = BUNDLE_BUDGETS.totalJsBytes + 1
    grown.largestChunkBytes = BUNDLE_BUDGETS.largestChunkBytes + 1
    expect(evaluateBundleBudgets(grown).map((v) => v.scope)).toEqual(['total-js', 'largest-chunk'])
  })

  it('budgets keep documented headroom over the measured baseline', () => {
    expect(BUNDLE_BUDGETS.measuredOn).toBe('2026-12-31')
    expect(BUNDLE_BUDGETS.headroomRationale).toContain('15%')
    // Agent profile regressed to 755523 referenced bytes before Phase 68;
    // the budget must stay well below that so the regression cannot return.
    expect(BUNDLE_BUDGETS.routes['/agenti/[slug]']).toBeLessThan(755523)
  })
})

describe('lazy splits (Phase 68)', () => {
  it('contact dialog (zod + react-hook-form) is never statically imported by a page or button', () => {
    for (const file of sourceFiles(SRC)) {
      const rel = path.relative(SRC, file)
      if (rel === path.join('components', 'dialogs', 'contact-form-dialog.tsx')) continue
      const source = readFileSync(file, 'utf8')
      expect(source, rel).not.toMatch(/^import\s+.*from\s+['"]@\/components\/dialogs\/contact-form-dialog['"]/m)
    }
    expect(read('components/agent-contact-button.tsx')).toContain("dynamic(() => import('@/components/dialogs/contact-form-dialog')")
    expect(read('views/property-page.tsx')).toContain("dynamic(() => import('@/components/dialogs/contact-form-dialog')")
  })

  it('zod and react-hook-form stay confined to the contact dialog and ui/form', () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => {
        const source = readFileSync(file, 'utf8')
        return staticImport(source, 'zod') || staticImport(source, 'react-hook-form') || staticImport(source, '@hookform/resolvers/zod')
      })
      .map((file) => path.relative(SRC, file))
      .filter((rel) => !rel.startsWith(path.join('app', 'api')))
    expect(offenders.sort()).toEqual([
      path.join('components', 'dialogs', 'contact-form-dialog.tsx'),
      path.join('components', 'ui', 'form.tsx'),
    ])
  })

  it('admin section panels and document dialogs load dynamically, not statically', () => {
    const admin = read('views/admin-page.tsx')
    for (const panel of ['virtual-tour-review-panel', 'agent-review-moderation-panel', 'audit-log-panel', 'data-quality-panel', 'lead-routing-panel', 'legal-compliance-panel']) {
      expect(admin, panel).not.toMatch(new RegExp(`^import\\s+.*${panel}`, 'm'))
      expect(admin, panel).toContain(`dynamic(() => import(`)
      expect(admin, panel).toContain(panel)
    }
    const documente = read('views/documente-page.tsx')
    for (const dialog of ['document-preview-modal', 'document-vault-panel', 'legal-document-builder-dialog', 'legal-document-request-dialog']) {
      expect(documente, dialog).not.toMatch(new RegExp(`^import\\s+.*${dialog}`, 'm'))
      expect(documente, dialog).toContain(dialog)
    }
    // Dialogs mount only when opened, so the chunk is not fetched with the list.
    expect(documente).toContain('builderKind &&')
    expect(documente).toContain('requestKind &&')
    expect(documente).toContain('previewDoc ? (')
  })

  it('virtual-tour viewer loads on demand from the property page', () => {
    const property = read('views/property-page.tsx')
    expect(property).not.toMatch(/^import\s+.*virtual-tour-viewer/m)
    expect(property).toContain("dynamic(() => import('@/components/property/virtual-tour-viewer')")
  })
})
