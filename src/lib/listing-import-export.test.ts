import { describe, expect, it, vi } from 'vitest'

import {
  buildListingCsv,
  escapeCsvCell,
  listingImportTemplateCsv,
  parseCsvText,
  parseLocalizedNumber,
  previewListingImport,
  runListingImport,
  LISTING_CSV_COLUMNS,
  MAX_LISTING_IMPORT_ROWS,
  type ListingCsvExportInput,
} from './listing-import-export'

const HEADER = LISTING_CSV_COLUMNS.join(',')

function row(overrides: Record<string, string> = {}): string {
  const base: Record<string, string> = {
    title: 'Apartament 3 camere Floreasca',
    description: 'Descriere suficient de lungă pentru anunț.',
    type: 'Apartament',
    transaction: 'VANZARE',
    price: '185000',
    currency: 'EUR',
    area_sqm: '85',
    rooms: '3',
    bathrooms: '2',
    floor: '4',
    total_floors: '8',
    year_built: '2015',
    address: 'Strada Exemplu 1',
    zone: 'Floreasca',
    sector: 'Sector 1',
    city: 'București',
  }
  const merged = { ...base, ...overrides }
  return LISTING_CSV_COLUMNS.map((column) => {
    const value = merged[column] ?? ''
    return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
  }).join(',')
}

const exportInput: ListingCsvExportInput = {
  id: 'p1',
  slug: 'apartament-3-camere-floreasca-x',
  title: '=SUM(A1:A2) apartament',
  description: 'Linia unu\nLinia "doi", cu virgulă',
  type: 'Apartament',
  transaction: 'VANZARE',
  price: 185000,
  currency: 'EUR',
  areaSqm: 85.5,
  rooms: 3,
  bathrooms: 2,
  floor: 4,
  totalFloors: 8,
  yearBuilt: 2015,
  address: 'Strada Exemplu 1',
  zone: 'Floreasca',
  sector: 'Sector 1',
  city: 'București',
  lat: 44.46,
  lng: -26.1,
  status: 'PUBLISHED',
  featured: true,
  coverUrl: 'https://example.com/a.jpg',
  galleryUrls: ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
}

describe('CSV export', () => {
  it('escapes formula injection in string cells, not validated numbers', () => {
    expect(escapeCsvCell('=2+2')).toBe("'=2+2")
    expect(escapeCsvCell('  @SUM(A1)')).toBe("'  @SUM(A1)")
    expect(escapeCsvCell('+40700')).toBe("'+40700")
    expect(escapeCsvCell('-text')).toBe("'-text")
    expect(escapeCsvCell('Apartament')).toBe('Apartament')
    const csv = buildListingCsv([exportInput])
    expect(csv).toContain("'=SUM(A1:A2) apartament")
    expect(csv).toContain(',-26.1,')
    expect(csv).not.toContain("'-26.1")
  })

  it('quotes commas, quotes and newlines; BOM + CRLF; real fields present', () => {
    const csv = buildListingCsv([exportInput])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('\r\n')
    expect(csv).toContain('"Linia unu\nLinia ""doi"", cu virgulă"')
    expect(csv).toContain('https://example.com/a.jpg | https://example.com/b.jpg')
    expect(csv.split('\r\n')[0]).toBe(`\uFEFF${HEADER}`)
  })

  it('labels suspected demo rows with reasons, real rows nu', () => {
    const demo = buildListingCsv([
      { ...exportInput, id: 'd1', slug: 'studio-unirii', title: 'Studio (demo)' },
    ])
    expect(demo).toContain(',da,')
    expect(demo).toContain('slug din catalogul demo')
    const real = buildListingCsv([exportInput])
    expect(real).toContain(',nu,')
    const flagged = buildListingCsv([{ ...exportInput, isDemo: true }])
    expect(flagged).toContain('catalog demo încorporat')
  })

  it('template is header only', () => {
    expect(listingImportTemplateCsv()).toBe(`\uFEFF${HEADER}\r\n`)
  })
})

describe('CSV parsing', () => {
  it('parses quoted delimiters/newlines and semicolon files', () => {
    const parsed = parseCsvText('a;b\n"x;y";"linia\nunu"')
    expect(parsed.delimiter).toBe(';')
    expect(parsed.rows).toEqual([['a', 'b'], ['x;y', 'linia\nunu']])
  })

  it('reports an unclosed quote as a file error', () => {
    const preview = previewListingImport(`${HEADER}\n"neînchis`, [])
    expect(preview.fileErrors).toHaveLength(1)
    expect(preview.summary.valid).toBe(0)
  })

  it('parses Romanian and English numbers by kind', () => {
    expect(parseLocalizedNumber('185.000', 'price')).toBe(185000)
    expect(parseLocalizedNumber('185,000', 'price')).toBe(185000)
    expect(parseLocalizedNumber('85,5', 'measure')).toBe(85.5)
    expect(parseLocalizedNumber('1.250,50', 'price')).toBe(1250.5)
    expect(parseLocalizedNumber('1,250.50', 'price')).toBe(1250.5)
    expect(parseLocalizedNumber('44,46', 'coordinate')).toBe(44.46)
    expect(parseLocalizedNumber('abc', 'price')).toBeNull()
    expect(parseLocalizedNumber('12a', 'price')).toBeNull()
  })
})

describe('import dry-run', () => {
  it('validates a good row into a draft and creates nothing', () => {
    const preview = previewListingImport(`${HEADER}\n${row()}`, [])
    expect(preview.fileErrors).toEqual([])
    expect(preview.summary).toEqual({ total: 1, valid: 1, invalid: 0, duplicate: 0 })
    expect(preview.rows[0]!.draft).toMatchObject({
      title: 'Apartament 3 camere Floreasca',
      price: 185000,
      rooms: 3,
      sector: 'Sector 1',
    })
  })

  it('accepts Romanian headers, semicolons and decimal commas', () => {
    const text = [
      'titlu;descriere;tip;tranzactie;pret;suprafata;camere;adresa;zona;sector',
      'Casă Militari;Descriere lungă;Casa;Vânzare;250.000;120,5;4;Strada B 2;Militari;6',
    ].join('\n')
    const preview = previewListingImport(text, [])
    expect(preview.rows[0]!.status).toBe('valid')
    expect(preview.rows[0]!.draft).toMatchObject({ price: 250000, areaSqm: 120.5, sector: 'Sector 6' })
  })

  it('reports per-row field errors without failing the whole file', () => {
    const text = [
      HEADER,
      row({ title: '', price: '-5', sector: 'Sector 9', year_built: '1700' }),
      row({ title: 'Alt anunț valid', address: 'Strada C 3' }),
    ].join('\n')
    const preview = previewListingImport(text, [], { currentYear: 2026 })
    expect(preview.summary).toEqual({ total: 2, valid: 1, invalid: 1, duplicate: 0 })
    const fields = preview.rows[0]!.errors.map((error) => error.field)
    expect(fields).toContain('title')
    expect(fields).toContain('price')
    expect(fields).toContain('sector')
    expect(fields).toContain('year_built')
  })

  it('rejects unknown type/transaction/currency and non-http gallery URLs', () => {
    const preview = previewListingImport(
      `${HEADER}\n${row({
        type: 'Castel',
        transaction: 'SCHIMB',
        currency: 'GBP',
        gallery_urls: 'data:image/png;base64,AAAA',
      })}`,
      [],
    )
    const fields = preview.rows[0]!.errors.map((error) => error.field)
    expect(fields).toEqual(expect.arrayContaining(['type', 'transaction', 'currency', 'gallery_urls']))
  })

  it('land needs no rooms; floor above total and lone coordinates fail', () => {
    const land = previewListingImport(
      `${HEADER}\n${row({ type: 'Teren', rooms: '', bathrooms: '', floor: '', total_floors: '', year_built: '' })}`,
      [],
    )
    expect(land.rows[0]!.status).toBe('valid')
    expect(land.rows[0]!.draft?.rooms).toBe(0)

    const bad = previewListingImport(
      `${HEADER}\n${row({ floor: '9', total_floors: '8', lat: '44.4' })}`,
      [],
    )
    expect(bad.rows[0]!.errors.map((error) => error.field)).toEqual(
      expect.arrayContaining(['floor', 'lat']),
    )
  })

  it('detects duplicates in-file and against existing listings', () => {
    const existing = [{ id: 'p9', slug: 'vechi', title: 'Existent', address: 'Strada Veche 9' }]
    const text = [
      HEADER,
      row(),
      row(),
      row({ title: 'Existent', address: 'Strada Veche 9' }),
      row({ id: 'p9', title: 'Alt titlu', address: 'Strada Nouă 1' }),
    ].join('\n')
    const preview = previewListingImport(text, existing)
    expect(preview.rows.map((item) => item.status)).toEqual([
      'valid',
      'duplicate',
      'duplicate',
      'duplicate',
    ])
    expect(preview.summary.duplicate).toBe(3)
  })

  it('missing required columns and unknown columns are stated', () => {
    const preview = previewListingImport('title,coloana_mea\nX,1', [])
    expect(preview.fileErrors[0]!).toContain('description')
    expect(preview.ignoredColumns).toEqual(['coloana_mea'])
  })

  it('featured/status/demo markers warn instead of importing silently', () => {
    const preview = previewListingImport(
      `${HEADER}\n${row({ featured: 'da', status: 'DRAFT', demo_suspect: 'da' })}`,
      [],
    )
    expect(preview.rows[0]!.status).toBe('valid')
    expect(preview.rows[0]!.warnings.join(' ')).toContain('Evidențiat')
    expect(preview.rows[0]!.warnings.join(' ')).toContain('DRAFT')
    expect(preview.rows[0]!.warnings.join(' ')).toContain('demo_suspect')
  })

  it('rows past the import cap are invalid, not silently dropped', () => {
    const lines = [HEADER]
    for (let i = 0; i < MAX_LISTING_IMPORT_ROWS + 1; i += 1) {
      lines.push(row({ title: `Anunț ${i}`, address: `Strada ${i}` }))
    }
    const preview = previewListingImport(lines.join('\n'), [])
    expect(preview.summary.total).toBe(MAX_LISTING_IMPORT_ROWS + 1)
    expect(preview.rows[MAX_LISTING_IMPORT_ROWS]!.status).toBe('invalid')
  })

  it('export round-trips: own export re-imports as duplicate, formula title unescaped', () => {
    const csv = buildListingCsv([exportInput])
    const againstSelf = previewListingImport(csv, [
      { id: 'p1', slug: exportInput.slug, title: exportInput.title, address: exportInput.address },
    ])
    expect(againstSelf.rows[0]!.status).toBe('duplicate')

    const fresh = previewListingImport(csv, [])
    expect(fresh.rows[0]!.status).toBe('valid')
    expect(fresh.rows[0]!.draft?.title).toBe('=SUM(A1:A2) apartament')
    expect(fresh.rows[0]!.draft?.galleryUrls).toHaveLength(2)
    expect(fresh.rows[0]!.draft?.lng).toBe(-26.1)
  })
})

describe('import execution', () => {
  it('creates only valid rows, continues past failures, reports each', async () => {
    const text = [
      HEADER,
      row({ title: 'Primul', address: 'Strada 1' }),
      row({ title: 'Al doilea', address: 'Strada 2' }),
      row({ title: 'Invalid', address: 'Strada 3', price: '0' }),
      row({ title: 'Primul', address: 'Strada 1' }),
    ].join('\n')
    const preview = previewListingImport(text, [])
    const create = vi
      .fn()
      .mockResolvedValueOnce({ id: 'new-1' })
      .mockRejectedValueOnce(new Error('RLS: respins'))
    const results = await runListingImport(preview, create)
    expect(create).toHaveBeenCalledTimes(2)
    expect(results).toEqual([
      { rowNumber: 1, label: 'Primul', outcome: 'created', propertyId: 'new-1', message: null },
      { rowNumber: 2, label: 'Al doilea', outcome: 'failed', propertyId: null, message: 'RLS: respins' },
    ])
  })
})
