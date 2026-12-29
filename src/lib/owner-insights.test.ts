import { describe, expect, it } from 'vitest'
import {
  buildFunnel,
  buildPerformanceSeries,
  buildPricePositionSeries,
  compareWindows,
  computeZoneMedian,
  isDemoSubject,
  type InsightComparable,
  type InsightSubject,
} from './owner-insights'
import type { PriceHistoryEntry } from './price-history'
import type { PropertyMetric } from './transaction-workspace-core'

const NOW = new Date('2026-12-29T12:00:00Z')
const metric = (patch: Partial<PropertyMetric>): PropertyMetric => ({
  property_id: 'p1',
  metric_date: '2026-12-29',
  views: 0,
  favorites: 0,
  inquiries: 0,
  viewings: 0,
  ...patch,
})

describe('buildPerformanceSeries', () => {
  it('fills the window, sums duplicates, drops other owners and invalid rows', () => {
    const series = buildPerformanceSeries(
      [
        metric({ metric_date: '2026-12-28', views: 10, inquiries: 2 }),
        metric({ metric_date: '2026-12-28', views: 5, viewings: 1 }),
        metric({ metric_date: '2026-12-29', views: 3, favorites: 1 }),
        metric({ property_id: 'other-owner', metric_date: '2026-12-29', views: 999 }),
        metric({ metric_date: 'not-a-date', views: 50 }),
        metric({ metric_date: '2026-11-01', views: 7 }),
      ],
      'p1',
      7,
      NOW,
    )
    expect(series.startDate).toBe('2026-12-23')
    expect(series.endDate).toBe('2026-12-29')
    expect(series.days).toHaveLength(7)
    expect(series.totals).toEqual({ views: 18, favorites: 1, inquiries: 2, viewings: 1 })
    expect(series.recordedDays).toBe(2)
    expect(series.days[0]).toMatchObject({ date: '2026-12-23', views: 0, recorded: false })
    expect(series.peakDay).toEqual({ date: '2026-12-28', views: 15 })
    expect(series.firstInquiryDate).toBe('2026-12-28')
    expect(series.firstViewingDate).toBe('2026-12-28')
    // Earliest loaded row is the recording bound, even outside the window.
    expect(series.earliestRecordedDate).toBe('2026-11-01')
  })

  it('empty metrics: zero totals, no peak, no firsts, no recording bound', () => {
    const series = buildPerformanceSeries([], 'p1', 30, NOW)
    expect(series.totals.views).toBe(0)
    expect(series.recordedDays).toBe(0)
    expect(series.peakDay).toBeNull()
    expect(series.firstInquiryDate).toBeNull()
    expect(series.earliestRecordedDate).toBeNull()
  })

  it('clamps negative and non-finite counters to zero', () => {
    const series = buildPerformanceSeries(
      [metric({ views: -4, favorites: Number.NaN, inquiries: 2.9 })],
      'p1',
      7,
      NOW,
    )
    expect(series.totals).toEqual({ views: 0, favorites: 0, inquiries: 2, viewings: 0 })
  })
})

describe('compareWindows / buildFunnel', () => {
  it('delta vs previous equal window; null without a base', () => {
    const comparison = compareWindows(
      [
        metric({ metric_date: '2026-12-29', views: 20, inquiries: 4 }),
        metric({ metric_date: '2026-12-20', views: 10 }),
      ],
      'p1',
      7,
      NOW,
    )
    expect(comparison.previousStartDate).toBe('2026-12-16')
    expect(comparison.previousEndDate).toBe('2026-12-22')
    expect(comparison.deltaPercent.views).toBe(100)
    expect(comparison.deltaPercent.inquiries).toBeNull()
  })

  it('funnel rates are null on zero denominators', () => {
    const funnel = buildFunnel({ views: 100, favorites: 10, inquiries: 5, viewings: 0 })
    expect(funnel.map((step) => step.rateFromPrevious)).toEqual([null, 10, 50, 0])
    expect(buildFunnel({ views: 0, favorites: 0, inquiries: 0, viewings: 0 })[1]?.rateFromPrevious).toBeNull()
  })
})

const subject: InsightSubject = {
  id: 'p1',
  slug: 'apartament-real',
  title: 'Apartament real',
  zone: 'Floreasca',
  city: 'București',
  type: 'apartment',
  transaction_type: 'sale',
  price: 150000,
  currency: 'EUR',
  area_sqm: 50,
}
const comparable = (patch: Partial<InsightComparable>): InsightComparable => ({
  id: 'c1',
  slug: 'alt-anunt',
  title: 'Alt anunț',
  status: 'PUBLISHED',
  zone: 'Floreasca',
  city: 'București',
  type: 'apartment',
  transaction_type: 'sale',
  price: 100000,
  currency: 'EUR',
  area_sqm: 50,
  ...patch,
})

describe('computeZoneMedian', () => {
  it('median with n>=3, quartiles and bounds; demo and mismatches excluded', () => {
    const zone = computeZoneMedian(subject, [
      comparable({ id: 'a', price: 100000 }), // 2000/m²
      comparable({ id: 'b', price: 125000 }), // 2500
      comparable({ id: 'c', price: 150000 }), // 3000
      comparable({ id: 'd', price: 175000 }), // 3500
      comparable({ id: 'p1', price: 1 }), // subject itself
      comparable({ id: 'demo', slug: 'apartament-4-camere-floreasca', price: 500000 }),
      comparable({ id: 'rent', transaction_type: 'rent', price: 500 }),
      comparable({ id: 'draft', status: 'DRAFT', price: 500 }),
      comparable({ id: 'ron', currency: 'RON', price: 500000 }),
      comparable({ id: 'bad', area_sqm: 0 }),
    ])
    expect(zone.n).toBe(4)
    expect(zone.demoExcluded).toBe(1)
    expect(zone.medianPerSqm).toBe(2750)
    expect(zone.minPerSqm).toBe(2000)
    expect(zone.maxPerSqm).toBe(3500)
    expect(zone.q1PerSqm).not.toBeNull()
  })

  it('below n=3 no median is invented', () => {
    const zone = computeZoneMedian(subject, [
      comparable({ id: 'a' }),
      comparable({ id: 'b', price: 200000 }),
    ])
    expect(zone.n).toBe(2)
    expect(zone.medianPerSqm).toBeNull()
    expect(zone.minPerSqm).toBeNull()
  })

  it('missing subject zone/type/currency yields an empty sample', () => {
    const zone = computeZoneMedian({ ...subject, zone: null }, [comparable({})])
    expect(zone.n).toBe(0)
    expect(zone.medianPerSqm).toBeNull()
  })
})

describe('buildPricePositionSeries', () => {
  const entry = (patch: Partial<PriceHistoryEntry>): PriceHistoryEntry => ({
    oldPrice: null,
    newPrice: 150000,
    currency: 'EUR',
    changedAt: '2026-10-01T00:00:00Z',
    source: 'initial',
    ...patch,
  })
  const zone = computeZoneMedian(subject, [
    comparable({ id: 'a', price: 100000 }),
    comparable({ id: 'b', price: 125000 }),
    comparable({ id: 'c', price: 150000 }),
  ]) // median 2500/m²

  it('points oldest-first, €/m² vs today median, other currency excluded', () => {
    const series = buildPricePositionSeries(
      [
        entry({ source: 'update', oldPrice: 150000, newPrice: 125000, changedAt: '2026-12-01T00:00:00Z' }),
        entry({}),
        entry({ source: 'update', oldPrice: 125000, newPrice: 600000, currency: 'RON', changedAt: '2026-12-15T00:00:00Z' }),
      ],
      subject,
      zone,
      50,
    )
    expect(series.points.map((point) => point.pricePerSqm)).toEqual([3000, 2500])
    expect(series.points[0]?.diffVsMedianPercent).toBe(20)
    expect(series.points[1]?.diffVsMedianPercent).toBe(0)
    expect(series.recordingSince).toBe('2026-10-01T00:00:00Z')
    expect(series.otherCurrencyExcluded).toBe(1)
    expect(series.possiblyTruncated).toBe(false)
  })

  it('no median (n<3): points carry null diff, never a benchmark', () => {
    const thin = computeZoneMedian(subject, [comparable({ id: 'a' })])
    const series = buildPricePositionSeries([entry({})], subject, thin, 50)
    expect(series.points[0]?.diffVsMedianPercent).toBeNull()
  })

  it('bounded read without baseline is flagged possibly truncated', () => {
    const entries = [
      entry({ source: 'update', oldPrice: 1, changedAt: '2026-12-01T00:00:00Z' }),
      entry({ source: 'update', oldPrice: 1, changedAt: '2026-12-02T00:00:00Z' }),
    ]
    expect(buildPricePositionSeries(entries, subject, zone, 2).possiblyTruncated).toBe(true)
    expect(buildPricePositionSeries(entries, subject, zone, 50).possiblyTruncated).toBe(false)
  })

  it('missing area yields no points', () => {
    const series = buildPricePositionSeries([entry({})], { ...subject, area_sqm: null }, zone, 50)
    expect(series.points).toEqual([])
  })
})

describe('isDemoSubject', () => {
  it('flags demo catalogue slug, passes real listings', () => {
    expect(isDemoSubject({ ...subject, slug: 'studio-unirii' })).toBe(true)
    expect(isDemoSubject(subject)).toBe(false)
  })
})
