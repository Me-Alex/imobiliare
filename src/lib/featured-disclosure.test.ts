import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { FEATURED_DISCLOSURE, FEATURED_HOME_DISCLOSURE, FEATURED_LABEL } from './featured-disclosure'
import { sortCatalogProperties } from './search-ranking'
import type { Property } from './types'

function tsxFiles(dir: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) found.push(...tsxFiles(full))
    else if (entry.endsWith('.tsx')) found.push(full)
  }
  return found
}

describe('disclosed featured labelling (Phase 90)', () => {
  it('one honest label; disclosure denies payment/popularity/endorsement', () => {
    expect(FEATURED_LABEL).toBe('Evidențiat')
    expect(FEATURED_DISCLOSURE).toContain('fără plată')
    expect(FEATURED_DISCLOSURE).toContain('Nu schimbă ordinea din catalog')
    expect(FEATURED_DISCLOSURE).toContain('nu înseamnă o recomandare')
    expect(FEATURED_HOME_DISCLOSURE).toContain('evidențierea nu o schimbă')
  })

  it('every featured badge surface uses the shared label, none hardcodes a variant', () => {
    const surfaces = [
      'src/components/property/property-card.tsx',
      'src/components/property/property-detail-dialog.tsx',
      'src/views/property-page.tsx',
      'src/views/adauga-proprietate-page.tsx',
    ]
    for (const rel of surfaces) {
      const source = readFileSync(path.join(process.cwd(), rel), 'utf8')
      expect(source, rel).toContain('FEATURED_LABEL')
      expect(source, rel).not.toContain('Recomandată')
      expect(source, rel).not.toContain('Evidențiat de proprietar')
    }
  })

  it('no surface labels a featured listing popular/recommended', () => {
    const offenders: string[] = []
    for (const file of tsxFiles(path.join(process.cwd(), 'src'))) {
      const source = readFileSync(file, 'utf8')
      // A featured conditional rendering an endorsement/popularity word.
      if (/featured[^<]{0,120}(Recomandat|Popular)/.test(source.replace(/\n/g, ' '))) offenders.push(file)
    }
    expect(offenders).toEqual([])
  })

  it('catalog sort ignores featured entirely (no hidden boost)', () => {
    const base = {
      price: 100000, areaSqm: 50, currency: 'EUR',
    } as unknown as Property
    const older = { ...base, id: 'a', featured: true, createdAt: '2026-01-01T00:00:00Z' } as Property
    const newer = { ...base, id: 'b', featured: false, createdAt: '2026-12-01T00:00:00Z' } as Property
    expect(sortCatalogProperties([older, newer], 'newest').map((p) => p.id)).toEqual(['b', 'a'])
    const cheapFeatured = { ...base, id: 'c', featured: true, price: 200000, createdAt: '2026-12-01T00:00:00Z' } as Property
    const cheapPlain = { ...base, id: 'd', featured: false, price: 90000, createdAt: '2026-01-01T00:00:00Z' } as Property
    expect(sortCatalogProperties([cheapFeatured, cheapPlain], 'priceAsc').map((p) => p.id)).toEqual(['d', 'c'])
  })

  it('fee honesty: no invented commission/fee defaults in calculators', () => {
    const calculator = readFileSync(
      path.join(process.cwd(), 'src/components/property/offer-costs-calculator.tsx'), 'utf8')
    // Fee fields start empty; a numeric default would be an invented price.
    expect(calculator).toContain('Fee inputs start empty on purpose')
    expect(calculator).not.toMatch(/commissionPercent:\s*['"]?\d/)
    expect(calculator).not.toMatch(/bankFees:\s*['"]?\d/)
    const terms = readFileSync(path.join(process.cwd(), 'src/app/termeni/page.tsx'), 'utf8')
    // Until the owner decides (Phase 89), tariffs stay an honest placeholder.
    expect(terms).toContain('Tarife și plăți')
    expect(terms).toContain('[DE COMPLETAT: dacă există servicii plătite')
  })
})
