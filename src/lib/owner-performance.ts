import type { WorkspaceProperty } from './transaction-workspace'
import { median, quantile, MIN_MEDIAN_SAMPLE, MIN_QUARTILE_SAMPLE } from './zone-evidence'

export type ComparablePosition = 'below-quartiles' | 'within-quartiles' | 'above-quartiles' | 'unknown'

/**
 * Comparable pricing for one listing against published platform listings
 * of the same type, zone, city, transaction and currency (slice 6).
 * Median and quartiles replace the old mean so one outlier listing does
 * not move the reference. The suggested range is the interquartile range
 * scaled to this listing's area — orientative, never an ANEVAR valuation.
 * Below MIN_MEDIAN_SAMPLE comparables no reference is shown at all.
 */
export function analyzeOwnerProperty(property: WorkspaceProperty, allComparables: WorkspaceProperty[]) {
  const area = Number(property.area_sqm)
  const price = Number(property.price)
  const validSubject = Number.isFinite(area) && area > 0 && Number.isFinite(price) && price > 0
  const propertyPricePerSqm = validSubject ? price / area : null
  const candidates = allComparables.filter(item => item.id !== property.id
    && Boolean(property.type && property.zone && property.city && property.transaction_type && property.currency)
    && item.type === property.type && item.zone === property.zone && item.city === property.city
    && item.transaction_type === property.transaction_type && item.currency === property.currency
    && Number(item.area_sqm) > 0 && Number(item.price) > 0)
  const values = candidates.map(item => Number(item.price) / Number(item.area_sqm)).filter(Number.isFinite)
  const hasComparison = validSubject && values.length >= MIN_MEDIAN_SAMPLE
  const marketMedian = hasComparison ? median(values) : null
  const marketQ1 = hasComparison && values.length >= MIN_QUARTILE_SAMPLE ? quantile(values, 0.25) : null
  const marketQ3 = hasComparison && values.length >= MIN_QUARTILE_SAMPLE ? quantile(values, 0.75) : null
  const differencePercent = marketMedian && propertyPricePerSqm
    ? (propertyPricePerSqm - marketMedian) / marketMedian * 100
    : null
  const position: ComparablePosition = !hasComparison || propertyPricePerSqm === null
    ? 'unknown'
    : marketQ1 !== null && marketQ3 !== null
      ? propertyPricePerSqm < marketQ1 ? 'below-quartiles' : propertyPricePerSqm > marketQ3 ? 'above-quartiles' : 'within-quartiles'
      : 'unknown'
  const suggestedRange = marketQ1 !== null && marketQ3 !== null && validSubject
    ? { min: Math.round(marketQ1 * area), max: Math.round(marketQ3 * area) }
    : null
  // Kept for the dashboard priority heuristic only; the UI shows the
  // median position and range, not an instructed percentage cut.
  const adjustmentPercent = differencePercent !== null && differencePercent > 8
    ? Math.min(15, Math.max(3, Math.round(differencePercent - 3)))
    : 0
  const recommendedPrice = adjustmentPercent ? Math.round(price * (1 - adjustmentPercent / 100)) : price
  return {
    /** @deprecated mean replaced by median; kept name-free for callers. */
    marketAverage: marketMedian,
    marketMedian,
    marketQ1,
    marketQ3,
    differencePercent,
    position,
    suggestedRange,
    propertyPricePerSqm,
    comparableCount: values.length,
    hasComparison,
    adjustmentPercent,
    recommendedPrice,
  }
}

export function ownerFeedbackText(item: Record<string, unknown>) {
  if (typeof item.feedback === 'string' && item.feedback.trim()) return item.feedback.trim()
  if (item.would_proceed === true) return 'Interes confirmat după vizionare.'
  if (item.would_proceed === false) return 'Nu dorește să continue în acest moment.'
  return 'Evaluare trimisă fără comentariu sau decizie.'
}

const eventLabels: Record<string, string> = {
  NEW: 'Nou', QUALIFIED: 'Calificat', VIEWING: 'Vizionare', OFFER: 'Ofertă', CONTRACT: 'Contract',
  CLOSED_WON: 'Finalizată', CLOSED_LOST: 'Închisă fără tranzacție', ACTIVE: 'Activă', ON_HOLD: 'În așteptare', CLOSED: 'Închisă',
  PENDING: 'În așteptare', SUBMITTED: 'Trimisă', ACCEPTED: 'Acceptată', REJECTED: 'Respinsă', WITHDRAWN: 'Retrasă', EXPIRED: 'Expirată', COUNTERED: 'Contraofertă',
}

export function ownerEventSummary(value: unknown): string {
  const summary = typeof value === 'string' ? value : ''
  const stage = /^Etapa a fost schimbată din ([A-Z_]+) în ([A-Z_]+)$/.exec(summary)
  const fromLabel = stage?.[1] ? eventLabels[stage[1]] : undefined
  const toLabel = stage?.[2] ? eventLabels[stage[2]] : undefined
  if (fromLabel && toLabel) return `Etapă: ${fromLabel} → ${toLabel}`
  const status = /^Starea (ofertei|tranzacției) a fost (?:actualizată|schimbată) în ([A-Z_]+)$/.exec(summary)
  const statusLabel = status?.[2] ? eventLabels[status[2]] : undefined
  if (status && statusLabel) return `${status[1] === 'ofertei' ? 'Ofertă' : 'Tranzacție'}: ${statusLabel}`
  return summary
}
