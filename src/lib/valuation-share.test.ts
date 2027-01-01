import { describe, expect, it } from 'vitest'
import {
  buildValuationShareUrl,
  parseValuationShareParams,
  valuationShareSummary,
  type ValuationShareInput,
} from './valuation-share'
import type { ValuationInsufficient } from './valuation'

const input: ValuationShareInput = {
  type: 'Apartament', transaction: 'Vanzare', zone: 'Floreasca', sector: 'Sector 1',
  areaSqm: 65, rooms: 3, floor: 4, yearBuilt: 2008, condition: 'Bun',
}

const insufficient: ValuationInsufficient = {
  status: 'insufficient_data', method: 'comparables-v2',
  computedAt: '2026-12-31T10:00:00Z', transactionKind: 'sale',
  sample: 2, demoExcluded: 1, unusableExcluded: 0,
  tierCounts: [
    { tier: 'zone-type', label: 'aceeași zonă și același tip', count: 1 },
    { tier: 'platform', label: 'toată platforma (toate tipurile)', count: 2 },
  ],
  unquantifiedFactors: ['etaj'],
}

describe('valuation share (Phase 116)', () => {
  it('share URL carries inputs only and round-trips', () => {
    const url = buildValuationShareUrl(input)
    expect(url.startsWith('/evaluare?')).toBe(true)
    expect(url).not.toMatch(/valoare|estimare|pret=/)
    expect(parseValuationShareParams(url.slice(url.indexOf('?')))).toEqual(input)
  })

  it('parse rejects out-of-bounds and ignores crafted figures', () => {
    expect(parseValuationShareParams('?tip=Apartament&tranzactie=Vanzare&zona=X&suprafata=0&camere=2')).toBeNull()
    expect(parseValuationShareParams('?tip=Apartament&tranzactie=Vanzare&suprafata=50&camere=2')).toBeNull()
    const parsed = parseValuationShareParams(
      '?tip=Apartament&tranzactie=Vanzare&zona=Floreasca&suprafata=65&camere=3&valoare=999999',
    )
    expect(parsed).toMatchObject({ zone: 'Floreasca', areaSqm: 65 })
    expect(parsed).not.toHaveProperty('valoare')
  })

  it('insufficient summary shares counts and method, no figure', () => {
    const text = valuationShareSummary(insufficient, input, 'https://example.ro/evaluare?x=1')
    expect(text).toContain('Metodă: comparables-v2')
    expect(text).toContain('date insuficiente — n=2')
    expect(text).toContain('Nu există o cifră estimată')
    expect(text).not.toContain('Valoare estimată:')
    expect(text).toContain('recalculează la deschidere')
  })
})
