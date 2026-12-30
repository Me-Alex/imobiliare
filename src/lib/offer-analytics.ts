/**
 * Phase 54: offer analytics — offer vs asking, from real offers only.
 *
 * Inventory: the live negotiation store is Supabase `property_offers`
 * (Phase 25 workflow): each row carries `offer_price`, a `list_price`
 * snapshot taken at submission, `offer_kind` (OFFER = buyer side,
 * COUNTER_OFFER = seller side), `parent_offer_id` chains and a status
 * moved only through the audited `transition_deal_offer` RPC. The
 * legacy Prisma `Offer` behind staff-only `/api/offers` is a separate
 * store and is deliberately not mixed in. No migration is needed:
 * every column read here predates Phase 25.
 *
 * Privacy / surface decision: `property_offers` RLS is participant-only
 * (admin, the offer's user, or `can_access_deal`). A public or
 * zone-level aggregate would need a security-definer RPC bypassing
 * that RLS over private negotiation positions; at small n it could
 * identify a party's flexibility on a specific listing, and even at
 * large n it publishes how far sellers here actually move — data the
 * parties never agreed to share. So analytics stay where the rows are
 * already readable: the owner/agent/admin dashboard, computed from
 * rows the caller's own RLS returns, aggregate-only. This module's row
 * shape carries no identity fields at all (no user_id, client name,
 * email or notes are ever selected for analytics).
 *
 * Honesty rules:
 * - The ratio distribution uses the FIRST buyer offer per deal, so a
 *   persistent negotiator revising five times does not count five
 *   times. Revisions and counter-offers are reported separately.
 * - There is no per-offer "acceptance rate": when an offer is
 *   accepted, the RPC auto-rejects the deal's other open offers
 *   ("superseded"), so ACCEPTED / (ACCEPTED + REJECTED) would mix
 *   genuine rejections with bookkeeping closures. Acceptance is
 *   reported at deal level instead — deals that ended with an
 *   accepted offer, over deals whose negotiation is closed — with
 *   the denominator always stated and a floor below which only the
 *   counts show.
 * - Medians/quartiles/rates have n= floors; below them the state is
 *   explicitly "insufficient", never a number dressed as a pattern.
 *   Raw counts are facts and always show with their n=.
 * - Rows with unusable prices (missing, non-positive, or a ratio
 *   above the sanity cap — a data error, not an offer) are excluded
 *   from ratio stats and counted as excluded, not silently dropped.
 * - `list_price` is the snapshot recorded at submission (inherited
 *   down the chain), so ratios are vs the asking price at offer
 *   time, not today's price. Caveat: the submission fallback uses
 *   the offer amount itself when no property price is available,
 *   which would record a ratio of exactly 100%; that path needs a
 *   missing property price and cannot be told apart from a genuine
 *   full-price offer after the fact.
 */

import { median, quantile } from './zone-evidence'

/** Below this many first offers, no median ratio is shown. */
export const OFFER_MEDIAN_FLOOR = 5
/** Below this many first offers, no quartiles are shown. */
export const OFFER_QUARTILE_FLOOR = 8
/** Below this many closed deals, no acceptance share is shown. */
export const OFFER_ACCEPTANCE_FLOOR = 5
/** Ratios above this are treated as data errors, not offers. */
export const OFFER_RATIO_SANITY_CAP = 2
/** Bounded read for the dashboard snapshot; truncation is disclosed. */
export const OFFER_ANALYTICS_LIMIT = 1000

export const OFFER_ANALYTICS_COLUMNS =
  'id,property_id,deal_id,parent_offer_id,offer_kind,offer_price,list_price,currency,status,created_at'

/** Explicit row shape; no identity fields by construction. */
export interface OfferAnalyticsRow {
  id: string
  property_id?: string | null
  deal_id?: string | null
  parent_offer_id?: string | null
  offer_kind?: string | null
  offer_price?: number | string | null
  list_price?: number | string | null
  currency?: string | null
  status?: string | null
  created_at?: string | null
}

export type OfferOutcomeKey =
  | 'SUBMITTED' | 'COUNTERED' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'EXPIRED' | 'OTHER'

export const OFFER_OUTCOME_LABELS: Record<OfferOutcomeKey, string> = {
  SUBMITTED: 'În așteptarea răspunsului',
  COUNTERED: 'Înlocuită de o contraofertă / revizuire',
  ACCEPTED: 'Acceptate în dosar',
  REJECTED: 'Respinsă / închisă la acceptarea altei oferte',
  WITHDRAWN: 'Retrasă',
  EXPIRED: 'Expirată (înregistrată ca atare)',
  OTHER: 'Alt statut înregistrat',
}

const OUTCOME_KEYS: readonly OfferOutcomeKey[] = [
  'SUBMITTED', 'COUNTERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED', 'OTHER',
]

/** COUNTERED is terminal for the row: it was superseded by the next
 *  step in the chain. SUBMITTED and unknown statuses are still open. */
const TERMINAL_STATUSES = new Set(['ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED', 'COUNTERED'])

export interface RatioBucket {
  key: string
  label: string
  count: number
  /** Share of the ratio sample; null when the sample is empty. */
  share: number | null
}

const BUCKET_DEFS: ReadonlyArray<{ key: string; label: string; maxExclusive: number }> = [
  { key: 'under-85', label: 'Sub 85% din prețul cerut', maxExclusive: 0.85 },
  { key: '85-90', label: '85–90% din prețul cerut', maxExclusive: 0.9 },
  { key: '90-95', label: '90–95% din prețul cerut', maxExclusive: 0.95 },
  { key: '95-100', label: '95–100% din prețul cerut', maxExclusive: 1 },
  { key: 'at-or-above', label: 'La prețul cerut sau peste', maxExclusive: Number.POSITIVE_INFINITY },
]

export interface OfferAnalytics {
  /** All rows in scope (buyer offers + counter-offers). */
  totalRows: number
  buyerOffers: number
  counterOffers: number
  /** Distinct negotiations with at least one buyer offer. */
  deals: number
  /** Buyer offers beyond the first in their deal. */
  revisions: number
  /** Rows excluded from ratio stats for unusable prices. */
  excludedFromRatios: number
  /** First-buyer-offer ratio sample size. */
  ratioSample: number
  medianRatio: number | null
  ratioQ1: number | null
  ratioQ3: number | null
  buckets: RatioBucket[]
  /** Outcome counts over all buyer offers (facts, always shown). */
  outcomes: Record<OfferOutcomeKey, number>
  /** Median counter-offer ratio (seller side), floored like the rest. */
  counterSample: number
  medianCounterRatio: number | null
  /** Median ratio of ACCEPTED rows (either kind = agreed price). */
  acceptedSample: number
  medianAcceptedRatio: number | null
  /** Deal-level acceptance: closed deals and those ending accepted. */
  closedDeals: number
  acceptedDeals: number
  openDeals: number
  /** acceptedDeals / closedDeals; null below the floor (counts only). */
  acceptanceShare: number | null
}

function ratioOf(row: OfferAnalyticsRow): number | null {
  const offer = Number(row.offer_price)
  const list = Number(row.list_price)
  if (!Number.isFinite(offer) || !Number.isFinite(list) || offer <= 0 || list <= 0) return null
  const ratio = offer / list
  return ratio <= OFFER_RATIO_SANITY_CAP ? ratio : null
}

function outcomeOf(row: OfferAnalyticsRow): OfferOutcomeKey {
  const status = typeof row.status === 'string' ? row.status.toUpperCase() : ''
  return (OUTCOME_KEYS as readonly string[]).includes(status)
    ? (status as OfferOutcomeKey)
    : 'OTHER'
}

function createdAtMs(row: OfferAnalyticsRow): number {
  const parsed = row.created_at ? Date.parse(row.created_at) : Number.NaN
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY
}

function flooredMedian(values: number[]): number | null {
  return values.length >= OFFER_MEDIAN_FLOOR ? median(values) : null
}

/**
 * Aggregate offer rows the caller could already read under RLS.
 * `propertyId` scopes to one listing; `excludedPropertyIds` removes
 * demo listings from a portfolio aggregate. Both may be combined.
 */
export function aggregateOffers(
  rows: readonly OfferAnalyticsRow[],
  options: { propertyId?: string | null; excludedPropertyIds?: ReadonlySet<string> } = {},
): OfferAnalytics {
  const scoped = rows.filter((row) => {
    if (options.propertyId && row.property_id !== options.propertyId) return false
    if (row.property_id && options.excludedPropertyIds?.has(row.property_id)) return false
    return true
  })

  const buyer = scoped.filter((row) => row.offer_kind !== 'COUNTER_OFFER')
  const counters = scoped.filter((row) => row.offer_kind === 'COUNTER_OFFER')

  // Group buyer offers by negotiation. Rows without a deal (legacy
  // direct offers an admin may see) each form their own negotiation —
  // their chain, if any, is not recorded, so nothing is merged.
  const byDeal = new Map<string, OfferAnalyticsRow[]>()
  for (const row of buyer) {
    const key = row.deal_id ? `deal:${row.deal_id}` : `offer:${row.id}`
    const group = byDeal.get(key)
    if (group) group.push(row)
    else byDeal.set(key, [row])
  }
  const firstRatios: number[] = []
  let excludedFromRatios = 0
  for (const group of byDeal.values()) {
    const sorted = [...group].sort((a, b) => createdAtMs(a) - createdAtMs(b))
    const first = sorted[0]
    if (!first) continue
    const ratio = ratioOf(first)
    if (ratio === null) excludedFromRatios += 1
    else firstRatios.push(ratio)
  }

  const counterRatios: number[] = []
  for (const row of counters) {
    const ratio = ratioOf(row)
    if (ratio === null) excludedFromRatios += 1
    else counterRatios.push(ratio)
  }

  const acceptedRatios: number[] = []
  for (const row of scoped) {
    if (outcomeOf(row) !== 'ACCEPTED') continue
    const ratio = ratioOf(row)
    if (ratio !== null) acceptedRatios.push(ratio)
  }

  const outcomes = Object.fromEntries(
    OUTCOME_KEYS.map((key) => [key, 0]),
  ) as Record<OfferOutcomeKey, number>
  for (const row of buyer) outcomes[outcomeOf(row)] += 1

  // Deal-level acceptance. A deal is closed when no row in it (buyer
  // or counter) is still open; accepted when any row is ACCEPTED —
  // including an accepted counter-offer, which is the agreed price.
  const acceptedDealKeys = new Set<string>()
  const openDealKeys = new Set<string>()
  for (const row of scoped) {
    const key = row.deal_id ? `deal:${row.deal_id}` : `offer:${row.id}`
    if (outcomeOf(row) === 'ACCEPTED') acceptedDealKeys.add(key)
    const status = typeof row.status === 'string' ? row.status.toUpperCase() : ''
    if (!TERMINAL_STATUSES.has(status)) openDealKeys.add(key)
  }
  let closedDeals = 0
  let acceptedDeals = 0
  let openDeals = 0
  for (const key of byDeal.keys()) {
    if (openDealKeys.has(key)) openDeals += 1
    else {
      closedDeals += 1
      if (acceptedDealKeys.has(key)) acceptedDeals += 1
    }
  }
  // Counter-only deals (no buyer offer recorded) are not negotiations
  // a buyer started; they never enter the denominator.

  const buckets = BUCKET_DEFS.map((def, index) => {
    const lower = index === 0 ? 0 : BUCKET_DEFS[index - 1]?.maxExclusive ?? 0
    const count = firstRatios.filter(
      (ratio) => ratio >= lower && ratio < def.maxExclusive,
    ).length
    return {
      key: def.key,
      label: def.label,
      count,
      share: firstRatios.length ? count / firstRatios.length : null,
    }
  })

  return {
    totalRows: scoped.length,
    buyerOffers: buyer.length,
    counterOffers: counters.length,
    deals: byDeal.size,
    revisions: buyer.length - byDeal.size,
    excludedFromRatios,
    ratioSample: firstRatios.length,
    medianRatio: flooredMedian(firstRatios),
    ratioQ1: firstRatios.length >= OFFER_QUARTILE_FLOOR ? quantile(firstRatios, 0.25) : null,
    ratioQ3: firstRatios.length >= OFFER_QUARTILE_FLOOR ? quantile(firstRatios, 0.75) : null,
    buckets,
    outcomes,
    counterSample: counterRatios.length,
    medianCounterRatio: flooredMedian(counterRatios),
    acceptedSample: acceptedRatios.length,
    medianAcceptedRatio: flooredMedian(acceptedRatios),
    closedDeals,
    acceptedDeals,
    openDeals,
    acceptanceShare: closedDeals >= OFFER_ACCEPTANCE_FLOOR
      ? acceptedDeals / closedDeals
      : null,
  }
}

/** "92,5%" — ratio as a Romanian-formatted percentage of asking. */
export function formatOfferRatio(ratio: number): string {
  return `${new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 }).format(ratio * 100)}%`
}
