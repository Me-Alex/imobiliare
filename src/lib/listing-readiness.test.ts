import { describe, expect, it } from 'vitest'
import { previewListingImport } from './listing-import-export'
import {
  assessImportPreview,
  assessListingReadiness,
  type ListingReadinessInput,
} from './listing-readiness'

const COMPLETE: ListingReadinessInput = {
  label: 'Apartament Floreasca',
  type: 'Apartament',
  transaction: 'VANZARE',
  price: 185_000,
  currency: 'EUR',
  areaSqm: 85,
  rooms: 3,
  description: 'Apartament luminos, etaj 2 din 4, balcon închis, aproape de parc și metrou, acte pregătite.',
  photoCount: 8,
  hasCover: true,
  lat: 44.47,
  lng: 26.1,
  zone: 'Floreasca',
  yearBuilt: 2008,
  trust: {
    responsibleName: 'Operator',
    commissionDeclared: true,
    energyClass: 'B',
    cadastreStatus: 'REGISTERED',
    documentsStatus: 'AVAILABLE',
  },
}

const ids = (input: ListingReadinessInput) =>
  assessListingReadiness(input).warnings.map((w) => w.id)

describe('assessListingReadiness (Phase 79)', () => {
  it('a complete listing is ready with no warnings', () => {
    const readiness = assessListingReadiness(COMPLETE)
    expect(readiness.verdict).toBe('ready')
    expect(readiness.warnings).toEqual([])
  })

  it('flags missing/few photos, short description, no pin, unknown zone', () => {
    expect(ids({ ...COMPLETE, photoCount: 0, hasCover: false })).toContain('photos:none')
    expect(ids({ ...COMPLETE, photoCount: 2 })).toContain('photos:few')
    expect(ids({ ...COMPLETE, description: 'Scurt.' })).toContain('description:short')
    expect(ids({ ...COMPLETE, lat: null, lng: null })).toContain('location:no-pin')
    expect(ids({ ...COMPLETE, zone: 'Necunoscută' })).toContain('location:unknown-zone')
  })

  it('price heuristics catch digit/currency errors, EUR only, labelled heuristic', () => {
    const sale = assessListingReadiness({ ...COMPLETE, price: 850 })
    expect(sale.warnings.map((w) => w.id)).toContain('price:sale-too-low')
    expect(sale.warnings.find((w) => w.id === 'price:sale-too-low')?.message)
      .toContain('euristică, nu evaluare')

    expect(ids({ ...COMPLETE, transaction: 'INCHIRIERE', price: 185_000 }))
      .toContain('price:rent-too-high')
    // Non-EUR prices are never judged against EUR thresholds.
    expect(ids({ ...COMPLETE, currency: 'RON', price: 850 }))
      .not.toContain('price:sale-too-low')
    // A normal rent passes the price checks.
    expect(ids({ ...COMPLETE, transaction: 'INCHIRIERE', price: 850 })
      .filter((id) => id.startsWith('price:'))).toEqual([])
  })

  it('trust null (import) is unknown-to-complete, never passed; partial trust lists gaps', () => {
    expect(ids({ ...COMPLETE, trust: null })).toEqual(['trust:not-carried'])
    const partial = assessListingReadiness({
      ...COMPLETE,
      trust: { responsibleName: 'Operator' },
    })
    const warning = partial.warnings.find((w) => w.id === 'trust:incomplete')
    expect(warning?.message).toContain('comision')
    expect(warning?.message).toContain('cadastru')
    expect(warning?.message).not.toContain('responsabil,')
  })

  it('land needs no rooms/year; verdict is review when any warning fires', () => {
    const land = assessListingReadiness({
      ...COMPLETE, type: 'Teren', rooms: 0, yearBuilt: null,
    })
    expect(land.warnings.map((w) => w.id)).not.toContain('details:rooms-missing')
    expect(assessListingReadiness({ ...COMPLETE, photoCount: 1 }).verdict).toBe('review')
  })
})

describe('assessImportPreview (Phase 79 dry-run gate)', () => {
  const HEADER = 'title,description,type,transaction,price,currency,area_sqm,rooms,address,zone,sector,lat,lng,year_built,cover_image_url,gallery_urls'
  const gallery = Array.from({ length: 6 }, (_, i) => `https://example.ro/p${i}.jpg`).join(' | ')
  const goodRow = `Apartament Floreasca,"Apartament luminos, etaj 2 din 4, balcon închis, aproape de parc și metrou, acte pregătite.",Apartament,VANZARE,185000,EUR,85,3,Str. Exemplu 1,Floreasca,Sector 1,44.47,26.10,2008,https://example.ro/p0.jpg,"${gallery}"`
  const thinRow = 'Garsoniera Titan,Scurt,Garsoniera,INCHIRIERE,450,EUR,32,1,Str. Exemplu 2,Titan,Sector 3,,,,,'

  it('assesses valid rows only and counts warnings by id', () => {
    const preview = previewListingImport(`${HEADER}\n${goodRow}\n${thinRow}\n${goodRow}`, [])
    expect(preview.summary).toEqual({ total: 3, valid: 2, invalid: 0, duplicate: 1 })
    const report = assessImportPreview(preview)
    expect(report.assessed).toBe(2)
    // Import never carries trust, so even the complete row is review.
    expect(report.ready).toBe(0)
    expect(report.review).toBe(2)
    expect(report.warningCounts[0]).toEqual({ id: 'trust:not-carried', count: 2 })
    expect(report.byRow.get(1)?.warnings.map((w) => w.id)).toEqual(['trust:not-carried'])
    const thin = report.byRow.get(2)?.warnings.map((w) => w.id) ?? []
    expect(thin).toContain('photos:none')
    expect(thin).toContain('description:short')
    expect(thin).toContain('location:no-pin')
    // Duplicate row 3 is not assessed.
    expect(report.byRow.has(3)).toBe(false)
  })

  it('an empty/file-error preview assesses nothing', () => {
    const report = assessImportPreview(previewListingImport('', []))
    expect(report.assessed).toBe(0)
    expect(report.warningCounts).toEqual([])
  })
})
