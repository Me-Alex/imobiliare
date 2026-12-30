import { describe, expect, it } from 'vitest'
import type { Property } from '@/lib/types'
import { estimateValuation } from './valuation'
import {
  buildValuationReportCsv,
  buildValuationReportText,
  valuationReportFilename,
  type ValuationReportEstimate,
  type ValuationReportSubject,
} from './valuation-report'

let seq = 0
function listing(overrides: Partial<Property> = {}): Property {
  seq += 1
  return {
    id: `p${seq}`,
    title: `Anunț ${seq}`,
    slug: `anunt-${seq}`,
    description: '',
    type: 'Apartament',
    transaction: 'Vanzare',
    price: 130_000,
    currency: 'EUR',
    areaSqm: 65,
    rooms: 3,
    bathrooms: 1,
    floor: 4,
    yearBuilt: 2005,
    address: '',
    zone: 'Titan',
    sector: 'Sector 3',
    city: 'București',
    lat: null,
    lng: null,
    status: 'PUBLISHED',
    featured: false,
    coverUrl: null,
    galleryUrls: '[]',
    pricePerSqm: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

const subject: ValuationReportSubject = {
  type: 'Apartament',
  transaction: 'Vanzare',
  zone: 'Titan',
  sector: 'Sector 3',
  areaSqm: 65,
  rooms: 3,
  floor: 4,
  yearBuilt: 2005,
  condition: 'Bun',
}

const now = new Date('2026-12-30T00:00:00.000Z')

function estimated() {
  const properties = [
    ...Array.from({ length: 12 }, (_, i) =>
      listing({ price: (1800 + i * 50) * 65 }),
    ),
    listing({ price: 999_999, isDemo: true }),
  ]
  const result = estimateValuation(properties, subject, now)
  if (result.status !== 'estimated') throw new Error('expected estimate')
  return result
}

describe('valuation report export (Phase 41)', () => {
  it('exports subject, sample, dispersion, bands, sensitivity and comparables as CSV', () => {
    const result = estimated()
    const csv = buildValuationReportCsv(result, subject)
    expect(csv).toContain('metoda,comparables-v2')
    expect(csv).toContain('demo_excluse,1')
    expect(csv).toContain(`valoare_estimata_eur,${result.estimatedValue}`)
    expect(csv).toContain('grad_incredere_esantion,')
    expect(csv).toContain('central,Bandă centrală,interquartile')
    expect(csv).toContain('outer,Bandă extinsă,percentile-10-90')
    expect(csv).toContain('headline,Principal,')
    expect(csv).toContain(result.comparables[0]?.slug ?? 'missing-slug')
    expect(csv).toContain('nu înlocuiește o evaluare autorizată ANEVAR')
    expect(csv.endsWith('\n')).toBe(true)
  })

  it('escapes spreadsheet formula injection in comparable titles', () => {
    const result = estimated()
    const first = result.comparables[0]
    if (!first) throw new Error('expected comparable')
    const poisoned: ValuationReportEstimate = {
      ...result,
      comparables: [{ ...first, title: '=HYPERLINK("x")' }, ...result.comparables.slice(1)],
    }
    const csv = buildValuationReportCsv(poisoned, subject)
    expect(csv).toContain("'=HYPERLINK")
    expect(csv).not.toContain(',=HYPERLINK')
  })

  it('exports a readable text report with bands and sensitivity deltas', () => {
    const result = estimated()
    const text = buildValuationReportText(result, subject)
    expect(text).toContain('Raport de estimare — HQS Imobiliare')
    expect(text).toContain('n=12 anunțuri reale')
    expect(text).toContain('demo excluse: 1')
    expect(text).toContain('Benzi empirice ale comparabilelor:')
    expect(text).toContain('Tabel de sensibilitate')
    expect(text).toContain('nu intervale statistice de încredere')
    expect(text).toContain('ANEVAR')
  })

  it('exports insufficient data with counts and no value figure', () => {
    const result = estimateValuation([listing(), listing({ isDemo: true })], subject, now)
    expect(result.status).toBe('insufficient_data')
    const csv = buildValuationReportCsv(result, subject)
    expect(csv).toContain('status,insufficient_data')
    expect(csv).toContain('comparabile_reale,1')
    expect(csv).toContain('demo_excluse,1')
    expect(csv).not.toContain('valoare_estimata_eur')
    const text = buildValuationReportText(result, subject)
    expect(text).toContain('Date insuficiente')
    expect(text).not.toContain('Valoare estimată:')
  })

  it('states the gap for a pre-Phase-41 saved result instead of inventing rows', () => {
    const result = estimated()
    const legacy: ValuationReportEstimate = {
      ...result,
      method: 'comparables-v1',
      dispersion: undefined,
      confidenceBands: undefined,
      outerBandUnavailableReason: undefined,
      sensitivityTable: undefined,
    }
    const csv = buildValuationReportCsv(legacy, subject)
    expect(csv).toContain('comparables-v1')
    expect(csv).toContain('fără dispersie/benzi')
    expect(csv).not.toContain('percentile-10-90')
    const text = buildValuationReportText(legacy, subject)
    expect(text).toContain('rezultat salvat anterior (comparables-v1)')
    expect(text).not.toContain('Benzi empirice')
  })

  it('builds a deterministic slugified filename', () => {
    const result = estimated()
    expect(
      valuationReportFilename(
        result,
        { ...subject, type: 'Casă', zone: 'Bucureștii Noi' },
        'csv',
      ),
    ).toBe('hqs-estimare-casa-bucurestii-noi-2026-12-30.csv')
    expect(valuationReportFilename(result, subject, 'txt')).toBe(
      'hqs-estimare-apartament-titan-2026-12-30.txt',
    )
  })
})
