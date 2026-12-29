import { isSuspectedDemo } from '@/lib/demo-detection'
import type { PriceHistoryEntry } from '@/lib/price-history'
import type { PropertyMetric } from '@/lib/transaction-workspace-core'
import { median, MIN_MEDIAN_SAMPLE, MIN_QUARTILE_SAMPLE, quantile } from '@/lib/zone-evidence'

/**
 * Owner insights (Phase 16): listing performance and price position over
 * time, from records the platform actually stores.
 *
 * Sources and their limits, stated rather than smoothed over:
 * - `property_daily_metrics`: one row per property/day, written by the
 *   view RPC (unique viewer/day, PUBLISHED only) and triggers on
 *   favorites (net: un-favorite decrements, clamped at 0), leads
 *   (inquiries) and appointments (viewings = appointments created that
 *   day, not viewings held). Favorites/inquiries/viewings were backfilled
 *   from the source rows' created_at when the table was created; views
 *   only exist from when view counting was activated. A day with no row
 *   means zero events were recorded that day — it is NOT proof about
 *   days before recording existed, so the earliest recorded row is
 *   surfaced as the recording bound.
 * - `property_price_history`: trigger-written. The `initial` row is a
 *   baseline (for listings predating recording it carries the price at
 *   backfill time, dated at created_at), so neither the subject's price
 *   before its first recorded change nor a historical zone median can be
 *   reconstructed credibly. The price series therefore plots the
 *   subject's recorded €/m² points against TODAY's zone median as a
 *   fixed, labelled reference — never a fabricated historical median.
 * - Zone median: computed from currently PUBLISHED comparables (same
 *   zone/city/type/transaction/currency), demo-suspected listings
 *   excluded and counted, shown only at n >= MIN_MEDIAN_SAMPLE.
 *   Asking prices, not transaction prices; no external benchmark.
 *
 * Scoping: metrics/history reads are RLS-bound to owner/agent/admin and
 * the data layer queries by the selected property id; this lib also
 * drops rows for any other property id defensively. Comparables are
 * public published listings and only aggregates leave this module.
 */

export const INSIGHT_WINDOWS = [7, 30, 90] as const
export type InsightWindow = (typeof INSIGHT_WINDOWS)[number]
/** Metrics are loaded for twice the largest window (previous-period deltas). */
export const INSIGHT_METRICS_DAYS = 180
/** Comparable read bound; truncation is reported, never silent. */
export const INSIGHT_COMPARABLE_LIMIT = 200

const DAY_MS = 24 * 60 * 60 * 1000

function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function validCount(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0
}

export interface InsightDay {
  date: string
  views: number
  favorites: number
  inquiries: number
  viewings: number
  /** True when a metric row exists for this day (vs. filled zero). */
  recorded: boolean
}

export interface MetricTotals {
  views: number
  favorites: number
  inquiries: number
  viewings: number
}

export interface PerformanceSeries {
  windowDays: number
  /** Inclusive UTC date bounds of the window. */
  startDate: string
  endDate: string
  days: InsightDay[]
  totals: MetricTotals
  /** Days in the window that have a metric row. */
  recordedDays: number
  /** Earliest metric row inside the loaded data, or null when none. */
  earliestRecordedDate: string | null
  /** Peak views day in the window; null when all zero. */
  peakDay: { date: string; views: number } | null
  /** First day in the window with an inquiry / viewing; null when none. */
  firstInquiryDate: string | null
  firstViewingDate: string | null
}

function totalsOf(days: InsightDay[]): MetricTotals {
  return days.reduce<MetricTotals>(
    (totals, day) => ({
      views: totals.views + day.views,
      favorites: totals.favorites + day.favorites,
      inquiries: totals.inquiries + day.inquiries,
      viewings: totals.viewings + day.viewings,
    }),
    { views: 0, favorites: 0, inquiries: 0, viewings: 0 },
  )
}

/**
 * Daily series for one property over the last `windowDays` UTC days
 * (today included). Rows for other properties, invalid dates and
 * out-of-window rows are dropped; duplicate dates are summed. Days
 * without a row are filled with zeros and marked recorded=false so the
 * UI can distinguish "zero recorded" from "row present".
 */
export function buildPerformanceSeries(
  metrics: readonly PropertyMetric[],
  propertyId: string,
  windowDays: number,
  now: Date = new Date(),
): PerformanceSeries {
  const byDate = new Map<string, InsightDay>()
  let earliestRecordedDate: string | null = null
  for (const row of metrics) {
    if (!row || row.property_id !== propertyId) continue
    const date = typeof row.metric_date === 'string' ? row.metric_date.slice(0, 10) : ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T00:00:00Z`))) continue
    if (earliestRecordedDate === null || date < earliestRecordedDate) earliestRecordedDate = date
    const existing = byDate.get(date)
    const add = {
      views: validCount(row.views),
      favorites: validCount(row.favorites),
      inquiries: validCount(row.inquiries),
      viewings: validCount(row.viewings),
    }
    if (existing) {
      existing.views += add.views
      existing.favorites += add.favorites
      existing.inquiries += add.inquiries
      existing.viewings += add.viewings
    } else {
      byDate.set(date, { date, ...add, recorded: true })
    }
  }

  const days: InsightDay[] = []
  for (let offset = windowDays - 1; offset >= 0; offset -= 1) {
    const date = utcDayKey(new Date(now.getTime() - offset * DAY_MS))
    days.push(
      byDate.get(date) ?? { date, views: 0, favorites: 0, inquiries: 0, viewings: 0, recorded: false },
    )
  }

  const peak = days.reduce<InsightDay | null>(
    (best, day) => (day.views > 0 && (best === null || day.views > best.views) ? day : best),
    null,
  )
  return {
    windowDays,
    startDate: days[0]?.date ?? utcDayKey(now),
    endDate: days[days.length - 1]?.date ?? utcDayKey(now),
    days,
    totals: totalsOf(days),
    recordedDays: days.filter((day) => day.recorded).length,
    earliestRecordedDate,
    peakDay: peak ? { date: peak.date, views: peak.views } : null,
    firstInquiryDate: days.find((day) => day.inquiries > 0)?.date ?? null,
    firstViewingDate: days.find((day) => day.viewings > 0)?.date ?? null,
  }
}

export interface WindowComparison {
  current: MetricTotals
  previous: MetricTotals
  previousStartDate: string
  previousEndDate: string
  /** Percent change per metric; null when the previous window is 0 (no base). */
  deltaPercent: Record<keyof MetricTotals, number | null>
}

/** Current window vs. the immediately preceding window of equal length. */
export function compareWindows(
  metrics: readonly PropertyMetric[],
  propertyId: string,
  windowDays: number,
  now: Date = new Date(),
): WindowComparison {
  const current = buildPerformanceSeries(metrics, propertyId, windowDays, now)
  const previous = buildPerformanceSeries(
    metrics,
    propertyId,
    windowDays,
    new Date(now.getTime() - windowDays * DAY_MS),
  )
  const delta = (key: keyof MetricTotals): number | null =>
    previous.totals[key] > 0
      ? ((current.totals[key] - previous.totals[key]) / previous.totals[key]) * 100
      : null
  return {
    current: current.totals,
    previous: previous.totals,
    previousStartDate: previous.startDate,
    previousEndDate: previous.endDate,
    deltaPercent: {
      views: delta('views'),
      favorites: delta('favorites'),
      inquiries: delta('inquiries'),
      viewings: delta('viewings'),
    },
  }
}

export interface FunnelStep {
  key: keyof MetricTotals
  value: number
  /** Share of the previous step in percent; null when denominator is 0. */
  rateFromPrevious: number | null
}

/**
 * Views → favorites → inquiries → viewings. These are same-window
 * counters, not a tracked cohort: a viewing this week may come from a
 * view last week, so rates are labelled as window ratios in the UI.
 */
export function buildFunnel(totals: MetricTotals): FunnelStep[] {
  const keys: Array<keyof MetricTotals> = ['views', 'favorites', 'inquiries', 'viewings']
  return keys.map((key, index) => {
    const previousKey = keys[index - 1]
    const denominator = previousKey ? totals[previousKey] : 0
    return {
      key,
      value: totals[key],
      rateFromPrevious:
        index === 0 || denominator === 0 ? null : (totals[key] / denominator) * 100,
    }
  })
}

/* ------------------------------------------------------------------ */
/* Zone median (today) + subject price position over time              */
/* ------------------------------------------------------------------ */

export interface InsightComparable {
  id: string
  slug?: string | null
  title?: string | null
  cover_image_url?: string | null
  created_at?: string | null
  status?: string | null
  zone?: string | null
  city?: string | null
  type?: string | null
  transaction_type?: string | null
  price?: number | string | null
  currency?: string | null
  area_sqm?: number | string | null
}

export interface InsightSubject {
  id: string
  slug?: string | null
  title?: string | null
  cover_image_url?: string | null
  created_at?: string | null
  zone?: string | null
  city?: string | null
  type?: string | null
  transaction_type?: string | null
  price?: number | string | null
  currency?: string | null
  area_sqm?: number | string | null
}

export interface ZoneMedian {
  /** Comparables actually used. */
  n: number
  /** Demo-suspected comparables excluded from the sample. */
  demoExcluded: number
  /** €/m² median; null below the n>=3 floor. */
  medianPerSqm: number | null
  q1PerSqm: number | null
  q3PerSqm: number | null
  minPerSqm: number | null
  maxPerSqm: number | null
}

function positiveNumber(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

/**
 * Today's zone median €/m² from published comparables. The data layer
 * already filters server-side; this re-filters defensively (subject
 * itself, unpublished, mismatched zone/city/type/transaction/currency,
 * invalid price/area, demo-suspected) so a widened query can never
 * silently change the sample.
 */
export function computeZoneMedian(
  subject: InsightSubject,
  comparables: readonly InsightComparable[],
): ZoneMedian {
  const values: number[] = []
  let demoExcluded = 0
  const comparable =
    Boolean(subject.zone && subject.city && subject.type && subject.transaction_type && subject.currency)
  if (comparable) {
    for (const item of comparables) {
      if (!item || item.id === subject.id) continue
      if (item.status && item.status !== 'PUBLISHED') continue
      if (
        item.zone !== subject.zone ||
        item.city !== subject.city ||
        item.type !== subject.type ||
        item.transaction_type !== subject.transaction_type ||
        item.currency !== subject.currency
      ) {
        continue
      }
      const price = positiveNumber(item.price)
      const area = positiveNumber(item.area_sqm)
      if (price === null || area === null) continue
      if (isSuspectedDemo(item)) {
        demoExcluded += 1
        continue
      }
      values.push(price / area)
    }
  }
  const n = values.length
  const enough = n >= MIN_MEDIAN_SAMPLE
  return {
    n,
    demoExcluded,
    medianPerSqm: enough ? median(values) : null,
    q1PerSqm: enough && n >= MIN_QUARTILE_SAMPLE ? quantile(values, 0.25) : null,
    q3PerSqm: enough && n >= MIN_QUARTILE_SAMPLE ? quantile(values, 0.75) : null,
    minPerSqm: enough ? Math.min(...values) : null,
    maxPerSqm: enough ? Math.max(...values) : null,
  }
}

export interface PricePositionPoint {
  changedAt: string
  price: number
  pricePerSqm: number
  source: PriceHistoryEntry['source']
  /** Percent vs. today's zone median; null when no median (n<3). */
  diffVsMedianPercent: number | null
}

export interface PricePositionSeries {
  points: PricePositionPoint[]
  /** Date of the initial baseline when present in the bounded read. */
  recordingSince: string | null
  /** Entries dropped because they are in another currency. */
  otherCurrencyExcluded: number
  /** True when the bounded read may hide older entries (no baseline seen). */
  possiblyTruncated: boolean
}

/**
 * Subject's recorded price points as €/m² (current area — area history
 * is not recorded, stated in the UI), oldest first, each compared to
 * today's zone median. Points in another currency are excluded and
 * counted, never converted.
 */
export function buildPricePositionSeries(
  entries: readonly PriceHistoryEntry[],
  subject: InsightSubject,
  zone: ZoneMedian,
  readLimit: number,
): PricePositionSeries {
  const area = positiveNumber(subject.area_sqm)
  const currency = subject.currency ?? 'EUR'
  const sorted = [...entries]
    .filter((entry) => entry && Number.isFinite(Date.parse(entry.changedAt)) && entry.newPrice > 0)
    .sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt))
  const initial = sorted.find((entry) => entry.source === 'initial') ?? null
  let otherCurrencyExcluded = 0
  const points: PricePositionPoint[] = []
  if (area !== null) {
    for (const entry of sorted) {
      if (entry.currency !== currency) {
        otherCurrencyExcluded += 1
        continue
      }
      const pricePerSqm = entry.newPrice / area
      points.push({
        changedAt: entry.changedAt,
        price: entry.newPrice,
        pricePerSqm,
        source: entry.source,
        diffVsMedianPercent:
          zone.medianPerSqm !== null && zone.medianPerSqm > 0
            ? ((pricePerSqm - zone.medianPerSqm) / zone.medianPerSqm) * 100
            : null,
      })
    }
  }
  return {
    points,
    recordingSince: initial ? initial.changedAt : null,
    otherCurrencyExcluded,
    possiblyTruncated: initial === null && entries.length >= readLimit && entries.length > 0,
  }
}

/** Subject itself looks like demo/seed data: insights are not shown for it. */
export function isDemoSubject(subject: InsightSubject): boolean {
  return isSuspectedDemo(subject)
}
