import { describe, expect, it } from 'vitest'
import {
  buildMarketReport,
  buildMarketReportCsv,
  buildMarketReportText,
  defaultReportMonth,
  marketReportFilename,
  parseReportMonth,
  shiftReportMonth,
  type MarketReportHistoryRow,
  type MarketReportInput,
  type MarketReportListingRow,
} from './market-report'

const NOW = new Date('2026-12-30T12:00:00Z')

const listing = (patch: Partial<MarketReportListingRow>): MarketReportListingRow => ({
  id: 'p1',
  zone: 'Floreasca',
  transaction: 'sale',
  type: 'apartment',
  price: 200_000,
  currency: 'EUR',
  areaSqm: 100,
  rooms: 3,
  status: 'PUBLISHED',
  createdAt: '2026-01-05T10:00:00Z',
  ...patch,
})

const change = (patch: Partial<MarketReportHistoryRow>): MarketReportHistoryRow => ({
  propertyId: 'p1',
  newPrice: 200_000,
  oldPrice: 190_000,
  oldCurrency: null,
  currency: 'EUR',
  changedAt: '2026-11-15T10:00:00Z',
  source: 'update',
  ...patch,
})

function input(patch: Partial<MarketReportInput>): MarketReportInput {
  return {
    listings: [],
    historyRows: [],
    month: '2026-11',
    now: NOW,
    catalogueIsDemo: false,
    historyUnavailable: false,
    historyTruncated: false,
    historyLimit: 5000,
    ...patch,
  }
}

/** Three sale listings in one zone, each changing price in November. */
function threeSales() {
  const listings = [
    listing({ id: 'a', price: 110_000 }),
    listing({ id: 'b', price: 180_000 }),
    listing({ id: 'c', price: 300_000 }),
  ]
  const rows = [
    change({ propertyId: 'a', oldPrice: 100_000, newPrice: 110_000 }), // +10%
    change({ propertyId: 'b', oldPrice: 200_000, newPrice: 180_000 }), // -10%
    change({ propertyId: 'c', oldPrice: 300_000, newPrice: 300_000 }), // 0%
  ]
  return { listings, rows }
}

describe('parseReportMonth / defaultReportMonth / shiftReportMonth', () => {
  it('accepts a valid past or current month', () => {
    expect(parseReportMonth('2026-11', NOW)).toEqual({ ok: true, month: '2026-11' })
    expect(parseReportMonth('2026-12', NOW)).toEqual({ ok: true, month: '2026-12' })
  })

  it('rejects malformed and out-of-range months', () => {
    for (const value of [null, undefined, '', '2026-13', '2026-00', '2026-1', 'nov-2026', '1999-12']) {
      expect(parseReportMonth(value, NOW)).toEqual({ ok: false, reason: 'invalid' })
    }
  })

  it('rejects future months instead of reporting on no recordings', () => {
    expect(parseReportMonth('2027-01', NOW)).toEqual({ ok: false, reason: 'future' })
  })

  it('defaults to the latest recorded month, else last complete month', () => {
    expect(defaultReportMonth(['2026-09', '2026-11'], NOW)).toBe('2026-11')
    expect(defaultReportMonth([], NOW)).toBe('2026-11')
    // A future-dated recording month never becomes the default.
    expect(defaultReportMonth(['2027-03'], NOW)).toBe('2026-11')
  })

  it('shifts across year boundaries', () => {
    expect(shiftReportMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftReportMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftReportMonth('nope', 1)).toBeNull()
  })
})

describe('buildMarketReport month changes', () => {
  it('counts direction and median percent from recorded old/new prices', () => {
    const { listings, rows } = threeSales()
    const report = buildMarketReport(input({ listings, historyRows: rows }))
    const sale = report.changes.find((entry) => entry.kind === 'sale')
    expect(sale).toMatchObject({
      recordings: 3,
      distinctListings: 3,
      increased: 1,
      decreased: 1,
      unchanged: 1,
      currencySwitch: 0,
      directionUnknown: 0,
      percentSample: 3,
      medianPercentChange: 0,
    })
    expect(report.recordedMonths).toEqual(['2026-11'])
    expect(report.monthIsPartial).toBe(false)
  })

  it('never states direction across a currency switch or without an old price', () => {
    const { listings, rows } = threeSales()
    const extra = [
      change({ propertyId: 'a', oldPrice: 500_000, oldCurrency: 'RON', newPrice: 105_000, changedAt: '2026-11-20T10:00:00Z' }),
      change({ propertyId: 'b', oldPrice: null, newPrice: 175_000, changedAt: '2026-11-21T10:00:00Z' }),
    ]
    const report = buildMarketReport(input({ listings, historyRows: [...rows, ...extra] }))
    const sale = report.changes.find((entry) => entry.kind === 'sale')
    expect(sale?.recordings).toBe(5)
    expect(sale?.currencySwitch).toBe(1)
    expect(sale?.directionUnknown).toBe(1)
    expect(sale?.percentSample).toBe(3)
  })

  it('excludes demo, unpublished, initial, non-EUR and other-month rows', () => {
    const { listings, rows } = threeSales()
    const pollutedListings = [
      ...listings,
      listing({ id: 'demo', isDemo: true }),
      listing({ id: 'draft', status: 'DRAFT' }),
    ]
    const pollutedRows = [
      ...rows,
      change({ propertyId: 'demo' }),
      change({ propertyId: 'draft' }),
      change({ propertyId: 'a', source: 'initial', oldPrice: null, changedAt: '2026-11-01T10:00:00Z' }),
      change({ propertyId: 'a', currency: 'RON', newPrice: 500_000, changedAt: '2026-11-22T10:00:00Z' }),
      change({ propertyId: 'a', changedAt: '2026-10-15T10:00:00Z' }),
      change({ propertyId: 'unknown' }),
    ]
    const report = buildMarketReport(input({ listings: pollutedListings, historyRows: pollutedRows }))
    const sale = report.changes.find((entry) => entry.kind === 'sale')
    expect(sale?.recordings).toBe(3)
    expect(report.coverage.excludedInitial).toBe(1)
    expect(report.coverage.excludedListing).toBe(3)
    expect(report.snapshot.demoExcluded).toBe(1)
    expect(report.snapshot.unpublishedExcluded).toBe(1)
  })

  it('withholds the median percent below the sample floor, n= kept', () => {
    const listings = [listing({ id: 'a' }), listing({ id: 'b' })]
    const rows = [change({ propertyId: 'a' }), change({ propertyId: 'b' })]
    const report = buildMarketReport(input({ listings, historyRows: rows }))
    const sale = report.changes.find((entry) => entry.kind === 'sale')
    expect(sale?.percentSample).toBe(2)
    expect(sale?.medianPercentChange).toBeNull()
  })

  it('reconciles in-month recordings with the index points', () => {
    const { listings, rows } = threeSales()
    const rentListings = [1, 2, 3].map((n) =>
      listing({ id: `r${n}`, transaction: 'rent', price: 500 + n * 100, areaSqm: 50 }),
    )
    const rentRows = rentListings.map((entry) =>
      change({ propertyId: entry.id, oldPrice: entry.price - 50, newPrice: entry.price }),
    )
    const report = buildMarketReport(
      input({ listings: [...listings, ...rentListings], historyRows: [...rows, ...rentRows] }),
    )
    const fromChanges = report.changes.reduce((sum, entry) => sum + entry.recordings, 0)
    const fromPoints = report.zones.reduce(
      (sum, zone) =>
        sum + (zone.sale.point?.recordingsInMonth ?? 0) + (zone.rent.point?.recordingsInMonth ?? 0),
      0,
    )
    expect(fromChanges).toBe(6)
    expect(fromPoints).toBe(fromChanges)
  })
})

describe('buildMarketReport zone cells and gaps', () => {
  it('shows the month point with n= and median from the index', () => {
    const { listings, rows } = threeSales()
    const report = buildMarketReport(input({ listings, historyRows: rows }))
    const zone = report.zones[0]
    expect(zone?.zone).toBe('Floreasca')
    expect(zone?.sale.state).toBe('point')
    expect(zone?.sale.point).toMatchObject({ month: '2026-11', sample: 3, medianValue: 1800, index: 100 })
    expect(zone?.rent.state).toBe('no-series')
  })

  it('states before-first and after-last gaps instead of extending the series', () => {
    const { listings, rows } = threeSales()
    const before = buildMarketReport(input({ listings, historyRows: rows, month: '2026-10' }))
    expect(before.zones[0]?.sale.state).toBe('before-first-recorded')
    expect(before.zones[0]?.sale.point).toBeNull()
    expect(before.gapNotes.some((note) => note.includes('înainte de prima'))).toBe(true)

    const after = buildMarketReport(input({ listings, historyRows: rows, month: '2026-12' }))
    expect(after.zones[0]?.sale.state).toBe('after-last-recorded')
    expect(after.zones[0]?.sale.point).toBeNull()
    expect(after.monthIsPartial).toBe(true)
    expect(after.gapNotes.some((note) => note.includes('nu este extinsă'))).toBe(true)
    expect(after.gapNotes.some((note) => note.includes('încă în desfășurare'))).toBe(true)
  })

  it('labels a carried month with zero recordings, keeping the recorded prices', () => {
    const { listings, rows } = threeSales()
    const later = change({ propertyId: 'b', oldPrice: 180_000, newPrice: 190_000, changedAt: '2027-01-10T10:00:00Z' })
    const report = buildMarketReport(
      input({ listings, historyRows: [...rows, later], month: '2026-12', now: new Date('2027-02-01T00:00:00Z') }),
    )
    expect(report.zones[0]?.sale.state).toBe('point')
    expect(report.zones[0]?.sale.point?.recordingsInMonth).toBe(0)
    expect(report.changes.every((entry) => entry.recordings === 0)).toBe(true)
    expect(report.gapNotes.some((note) => note.includes('Nicio schimbare'))).toBe(true)
  })

  it('marks insufficient zone samples with n= and no median', () => {
    const listings = [listing({ id: 'a' }), listing({ id: 'b' })]
    const rows = [change({ propertyId: 'a' }), change({ propertyId: 'b' })]
    const report = buildMarketReport(input({ listings, historyRows: rows }))
    expect(report.zones[0]?.sale.state).toBe('insufficient')
    expect(report.zones[0]?.sale.point?.sample).toBe(2)
    expect(report.zones[0]?.sale.point?.medianValue).toBeNull()
  })

  it('lists zones without recordings and states truncation/demo/unavailable', () => {
    const { listings, rows } = threeSales()
    const withOtherZone = [...listings, listing({ id: 'z', zone: 'Militari' })]
    const report = buildMarketReport(
      input({ listings: withOtherZone, historyRows: rows, historyTruncated: true }),
    )
    expect(report.coverage.zonesWithoutRecordings).toEqual(['Militari'])
    expect(report.gapNotes.some((note) => note.includes('Militari'))).toBe(true)
    expect(report.gapNotes.some((note) => note.includes('mărginită la cele mai recente 5000'))).toBe(true)

    const demo = buildMarketReport(input({ listings, historyRows: [], catalogueIsDemo: true }))
    expect(demo.gapNotes[0]).toContain('demonstrativ')

    const unavailable = buildMarketReport(input({ listings, historyRows: [], historyUnavailable: true }))
    expect(unavailable.gapNotes.some((note) => note.includes('nu este încă disponibil'))).toBe(true)
    expect(unavailable.zones).toEqual([])
  })
})

describe('buildMarketReport snapshot', () => {
  it('computes current medians with n=, demo excluded, quartiles gated', () => {
    const listings = [
      listing({ id: 'a', price: 100_000 }),
      listing({ id: 'b', price: 200_000 }),
      listing({ id: 'c', price: 300_000 }),
      listing({ id: 'd', price: 400_000 }),
      listing({ id: 'r1', transaction: 'rent', price: 600 }),
      listing({ id: 'r2', transaction: 'rent', price: 800 }),
      listing({ id: 'demo', isDemo: true, price: 1 }),
    ]
    const report = buildMarketReport(input({ listings }))
    expect(report.snapshot).toMatchObject({
      realListings: 6,
      demoExcluded: 1,
      saleCount: 4,
      rentCount: 2,
      saleSample: 4,
      medianPricePerSqm: 2500,
      rentSample: 2,
      medianRent: null,
    })
    expect(report.snapshot.pricePerSqmQ1).not.toBeNull()
  })

  it('counts created-in-month only among still-published, unusable dates apart', () => {
    const listings = [
      listing({ id: 'a', createdAt: '2026-11-03T10:00:00Z' }),
      listing({ id: 'b', createdAt: '2026-10-03T10:00:00Z' }),
      listing({ id: 'c', createdAt: 'not-a-date' }),
      listing({ id: 'd', createdAt: '2027-05-03T10:00:00Z' }),
      listing({ id: 'e', createdAt: '2026-11-20T10:00:00Z', status: 'ARCHIVED' }),
    ]
    const report = buildMarketReport(input({ listings }))
    expect(report.snapshot.createdInMonthStillPublished).toBe(1)
    expect(report.snapshot.createdDateUnusable).toBe(2)
  })
})

describe('market report exports', () => {
  it('text export carries figures, n=, gaps and the not-archived caveat', () => {
    const { listings, rows } = threeSales()
    const report = buildMarketReport(input({ listings, historyRows: rows }))
    const text = buildMarketReportText(report)
    expect(text).toContain('2026-11')
    expect(text).toContain('n=3')
    expect(text).toContain('Floreasca')
    expect(text).toContain('nu este o ediție arhivată')
    expect(text).toContain('nu prețuri de tranzacționare')
  })

  it('csv export escapes formula cells and leaves gap values empty', () => {
    const listings = [
      listing({ id: 'a', zone: '=SUM(A1:A2)' }),
      listing({ id: 'b', zone: '=SUM(A1:A2)' }),
    ]
    const rows = [change({ propertyId: 'a' }), change({ propertyId: 'b' })]
    const report = buildMarketReport(input({ listings, historyRows: rows }))
    const csv = buildMarketReportCsv(report)
    expect(csv).toContain("'=SUM(A1:A2)")
    // Insufficient zone median exports empty, with the state stated.
    expect(csv).toContain('mediana_eur_mp,,2,')
    expect(csv).toContain('eșantion insuficient')
    expect(marketReportFilename('2026-11', 'csv')).toBe('raport-piata-2026-11.csv')
  })
})
