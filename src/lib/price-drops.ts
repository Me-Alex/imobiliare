import {
  priceChangePercent,
  priceHistoryEntryFromRow,
  type PriceHistorySource,
} from './price-history'
import { transactionKind } from './zone-evidence'

/**
 * Price-drop board (Phase 57), built ONLY from recorded rows in Supabase
 * `property_price_history` (Phase 5 slice 2) joined to listings that are
 * still published. A "drop" is one recorded change whose new price is
 * lower than its recorded old price in the SAME currency:
 *
 * - `initial` baseline rows are never drops. For listings that predated
 *   recording the baseline is backdated to the listing's created_at, and
 *   a fresh listing's baseline is a starting price, not a reduction.
 * - A change that also switched currency is never stated as a drop:
 *   the numeric difference across currencies is not a percent or an
 *   amount anyone saved. Such rows are excluded and counted.
 * - Demo and unpublished listings never enter the board. The server read
 *   joins published listings only (demo rows live in app code, never in
 *   the history table); this module re-enforces both exclusions.
 * - Each row is one recorded drop event. A listing reduced twice in the
 *   window appears twice, and the counts say so (drops n=, distinct
 *   listings stated separately). A later increase does not erase a drop
 *   that was recorded inside the window; the price shown after a drop
 *   is the recorded price at that moment, not necessarily today's.
 * - Sale and rent are separate sections, never mixed in one ranking.
 *   Within a section the sort is disclosed: percent descending, then
 *   most recent first. No aggregate (median/average drop) is claimed,
 *   so no sample floor is needed — counts are stated as n= instead.
 *
 * Recording caveat: history recording started when the Phase 5 slice 2
 * migration was applied; earlier changes are unknown and are not
 * estimated. The earliest recorded change still visible on a published
 * listing is reported as exactly that, never as the activation date.
 */

/** Selectable windows, in days. Anything else falls back to the default. */
export const PRICE_DROP_WINDOWS = [30, 90] as const
export type PriceDropWindowDays = (typeof PRICE_DROP_WINDOWS)[number]
export const PRICE_DROP_DEFAULT_WINDOW: PriceDropWindowDays = 30

/** Bounded history read for the board (newest first, +1 truncation probe). */
export const PRICE_DROP_HISTORY_LIMIT = 5000
/** Rows shown per section; the full in-window count is always stated. */
export const PRICE_DROP_BOARD_LIMIT = 100

export function parsePriceDropWindow(value: unknown): PriceDropWindowDays {
  const raw = Array.isArray(value) ? value[0] : value
  const parsed = typeof raw === 'string' ? Number(raw) : NaN
  return parsed === 90 ? 90 : PRICE_DROP_DEFAULT_WINDOW
}

/** Explicit listing shape this module reads (never another row's typeof). */
export interface PriceDropListingRow {
  id: string
  slug: string
  title: string
  zone: string
  transaction: string
  status?: string
  isDemo?: boolean
}

/** One recorded price change joined to its (published) listing. */
export interface PriceDropJoinedRow {
  propertyId: string
  oldPrice: number | null
  newPrice: number
  currency: string
  /** Currency of oldPrice when it differed; null/absent = same as currency. */
  oldCurrency?: string | null
  changedAt: string
  source: PriceHistorySource
  listing: PriceDropListingRow | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function listingFromEmbed(value: unknown): PriceDropListingRow | null {
  const embed = Array.isArray(value) ? value[0] : value
  if (!isRecord(embed)) return null
  if (typeof embed.id !== 'string' || !embed.id) return null
  if (typeof embed.slug !== 'string' || !embed.slug) return null
  return {
    id: embed.id,
    slug: embed.slug,
    title: typeof embed.title === 'string' && embed.title ? embed.title : embed.slug,
    zone:
      typeof embed.zone === 'string' && embed.zone
        ? embed.zone
        : typeof embed.city === 'string'
          ? embed.city
          : '',
    transaction: typeof embed.transaction_type === 'string' ? embed.transaction_type : '',
    status: typeof embed.status === 'string' ? embed.status : undefined,
  }
}

/**
 * Map one raw history row with its embedded `properties` listing.
 * Null when the row cannot be shown honestly (bad price/date, or the
 * joined listing is missing — e.g. no longer published).
 */
export function priceDropJoinedRowFromRow(row: unknown): PriceDropJoinedRow | null {
  if (!isRecord(row) || typeof row.property_id !== 'string' || !row.property_id) return null
  const entry = priceHistoryEntryFromRow(row)
  if (!entry) return null
  return {
    propertyId: row.property_id,
    oldPrice: entry.oldPrice,
    newPrice: entry.newPrice,
    currency: entry.currency,
    oldCurrency: entry.oldCurrency ?? null,
    changedAt: entry.changedAt,
    source: entry.source,
    listing: listingFromEmbed(row.properties),
  }
}

export type PriceDropKind = 'sale' | 'rent' | 'other'

export interface PriceDrop {
  propertyId: string
  slug: string
  title: string
  zone: string
  kind: PriceDropKind
  /** Recorded price before the drop. */
  oldPrice: number
  /** Recorded price after the drop (at that moment, not necessarily today). */
  newPrice: number
  /** Positive amount of the drop, in `currency`. */
  amount: number
  /** Positive percent of the drop, same currency only. */
  percent: number
  currency: string
  changedAt: string
  source: PriceHistorySource
}

export interface PriceDropSection {
  kind: PriceDropKind
  /** Drops shown, sorted percent desc then newest first, capped. */
  drops: PriceDrop[]
  /** All recorded drops of this kind in the window (before the cap). */
  totalDrops: number
  distinctListings: number
}

export interface PriceDropBoard {
  windowDays: PriceDropWindowDays
  /** Inclusive window bounds (ISO). */
  windowStart: string
  windowEnd: string
  sections: PriceDropSection[]
  /** All recorded drops in the window, across kinds. */
  totalDrops: number
  distinctListings: number
  /** Non-initial recorded changes in the window on published listings. */
  changesInWindow: number
  /** In-window changes excluded because the currency switched with the price. */
  excludedCurrencySwitch: number
  /** Baseline rows seen in the read (never counted as drops). */
  excludedInitial: number
  /** Rows for demo, unpublished or unknown listings. */
  excludedListing: number
  /** Rows outside the window or future-dated. */
  excludedOutsideWindow: number
}

const DAY_MS = 24 * 60 * 60 * 1000

export function computePriceDrops(
  rows: PriceDropJoinedRow[],
  windowDays: PriceDropWindowDays,
  now: Date = new Date(),
): PriceDropBoard {
  const endMs = now.getTime()
  const startMs = endMs - windowDays * DAY_MS
  let changesInWindow = 0
  let excludedCurrencySwitch = 0
  let excludedInitial = 0
  let excludedListing = 0
  let excludedOutsideWindow = 0
  const drops: PriceDrop[] = []

  for (const row of rows) {
    if (row.source === 'initial' || row.oldPrice === null) {
      excludedInitial += 1
      continue
    }
    const listing = row.listing
    if (
      !listing ||
      listing.isDemo ||
      (listing.status !== undefined && listing.status !== 'PUBLISHED')
    ) {
      excludedListing += 1
      continue
    }
    const changedMs = Date.parse(row.changedAt)
    if (!Number.isFinite(changedMs) || changedMs < startMs || changedMs > endMs) {
      excludedOutsideWindow += 1
      continue
    }
    changesInWindow += 1
    const oldCurrency = row.oldCurrency ?? row.currency
    if (oldCurrency !== row.currency) {
      // Numeric difference across currencies is not a drop anyone saved.
      excludedCurrencySwitch += 1
      continue
    }
    if (!(row.oldPrice > 0) || row.newPrice < 0 || row.newPrice >= row.oldPrice) continue
    const signed = priceChangePercent(row.oldPrice, row.newPrice, oldCurrency, row.currency)
    if (signed === null || signed >= 0) continue
    drops.push({
      propertyId: row.propertyId,
      slug: listing.slug,
      title: listing.title,
      zone: listing.zone,
      kind: transactionKind(listing.transaction),
      oldPrice: row.oldPrice,
      newPrice: row.newPrice,
      amount: row.oldPrice - row.newPrice,
      percent: -signed,
      currency: row.currency,
      changedAt: row.changedAt,
      source: row.source,
    })
  }

  // Disclosed sort: percent descending, then most recent first, then
  // title — no hidden tiebreaker, and amounts are never compared across
  // currencies.
  drops.sort(
    (a, b) =>
      b.percent - a.percent ||
      Date.parse(b.changedAt) - Date.parse(a.changedAt) ||
      a.title.localeCompare(b.title, 'ro-RO'),
  )

  const kinds: PriceDropKind[] = ['sale', 'rent', 'other']
  const sections: PriceDropSection[] = kinds
    .map((kind) => {
      const ofKind = drops.filter((drop) => drop.kind === kind)
      return {
        kind,
        drops: ofKind.slice(0, PRICE_DROP_BOARD_LIMIT),
        totalDrops: ofKind.length,
        distinctListings: new Set(ofKind.map((drop) => drop.propertyId)).size,
      }
    })
    .filter((section) => section.totalDrops > 0)

  return {
    windowDays,
    windowStart: new Date(startMs).toISOString(),
    windowEnd: new Date(endMs).toISOString(),
    sections,
    totalDrops: drops.length,
    distinctListings: new Set(drops.map((drop) => drop.propertyId)).size,
    changesInWindow,
    excludedCurrencySwitch,
    excludedInitial,
    excludedListing,
    excludedOutsideWindow,
  }
}
