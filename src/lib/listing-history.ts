/**
 * Public listing history timeline (Phase 61).
 *
 * Recorded changes only — this module assembles a timeline strictly from
 * timestamps the platform actually stored for a listing:
 * - `publishedAt` (`properties.published_at`, set by the admin publish
 *   action) when present, otherwise `createdAt` labelled as creation,
 *   never relabelled as publication;
 * - recorded price rows (`property_price_history`, trigger-written,
 *   Phase 5 slice 2) — the initial baseline and each price change;
 * - `verifiedAt`, only when the trust status is VERIFIED;
 * - `updatedAt` as a bare "last recorded update" whose cause is
 *   explicitly unknown (no field says what changed).
 *
 * Everything else is a stated gap, never reconstructed: status changes,
 * title/description/photo edits and any price change from before price
 * recording was activated are not recorded anywhere, so the timeline
 * says so instead of implying a complete history. Demo listings get no
 * timeline at all — their fixture dates are not events.
 */

import {
  PRICE_HISTORY_DETAIL_LIMIT,
  priceChangePercent,
  summarizePriceHistory,
  type PriceHistoryEntry,
  type PriceHistorySource,
} from './price-history'

export type ListingHistoryEventKind =
  | 'published'
  | 'created'
  | 'price_initial'
  | 'price_change'
  | 'verified'
  | 'last_update'

export interface ListingHistoryEvent {
  /** Stable key for rendering; derived from kind + timestamp + price row id. */
  id: string
  kind: ListingHistoryEventKind
  /** ISO timestamp as recorded. */
  at: string
  /** Price rows only: price before the change (null for the baseline). */
  oldPrice?: number | null
  /** Price rows only: price after the change / baseline price. */
  newPrice?: number
  currency?: string
  oldCurrency?: string | null
  /** Signed % for price changes; null across a currency switch. */
  percent?: number | null
  /** Price rows only: how the change was recorded. */
  source?: PriceHistorySource
}

export type ListingHistoryGap =
  | 'demo'
  | 'publication_date_unknown'
  | 'created_date_unknown'
  | 'price_history_unavailable'
  | 'price_history_empty'
  | 'price_before_recording_unknown'
  | 'price_recording_start_unknown'
  | 'price_history_bounded'
  | 'no_verification_recorded'
  | 'unrecorded_changes'

export const LISTING_HISTORY_GAP_LABELS: Record<ListingHistoryGap, string> = {
  demo: 'Anunț demonstrativ — datele din exemplu nu sunt evenimente reale, așa că nu afișăm un istoric.',
  publication_date_unknown:
    'Data publicării nu este înregistrată separat pentru acest anunț; arătăm doar data creării în platformă.',
  created_date_unknown: 'Data creării anunțului nu este înregistrată valid.',
  price_history_unavailable:
    'Istoricul de preț nu este disponibil pentru acest anunț (înregistrarea modificărilor nu este activă sau anunțul nu are rânduri înregistrate).',
  price_history_empty:
    'Acest anunț nu are încă nicio înregistrare în istoricul de preț.',
  price_before_recording_unknown:
    'Modificările de preț dinaintea activării istoricului nu sunt cunoscute.',
  price_recording_start_unknown:
    'Începutul înregistrării prețului nu apare în datele citite, așa că nu îl presupunem.',
  price_history_bounded: `Citirea istoricului de preț este mărginită la cele mai recente ${PRICE_HISTORY_DETAIL_LIMIT} de înregistrări; pot exista unele mai vechi, neafișate.`,
  no_verification_recorded:
    'Nu există o verificare administrativă înregistrată pentru acest anunț.',
  unrecorded_changes:
    'Schimbările de status, titlu, descriere sau fotografii nu sunt înregistrate, așa că nu apar aici — absența lor din cronologie nu înseamnă că nu au avut loc.',
}

export interface ListingHistoryInput {
  isDemo?: boolean
  createdAt?: string | null
  /** `properties.published_at`; absent/null when never recorded. */
  publishedAt?: string | null
  updatedAt?: string | null
  /**
   * Recorded price rows, newest first, bounded. `undefined` means the
   * read was unavailable (pre-migration / demo / legacy); `[]` means the
   * table was read and held no rows for this listing.
   */
  priceHistory?: PriceHistoryEntry[]
  trustVerificationStatus?: string | null
  verifiedAt?: string | null
}

export interface ListingHistory {
  /** True for demo listings: no events are claimed. */
  isDemo: boolean
  /** Recorded events, newest first. */
  events: ListingHistoryEvent[]
  /** Explicit gaps in what is known, in display order. */
  gaps: ListingHistoryGap[]
  /** Recorded price changes (non-initial rows) in the bounded read. */
  priceChangeCount: number
  /** Date price recording starts, when the baseline is in the read. */
  recordingSince: string | null
}

function validTime(value: string | null | undefined): number | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

/** Deterministic tie-break for events sharing a recorded timestamp. */
const KIND_ORDER: Record<ListingHistoryEventKind, number> = {
  last_update: 0,
  verified: 1,
  price_change: 2,
  price_initial: 3,
  published: 4,
  created: 5,
}

export function buildListingHistory(input: ListingHistoryInput): ListingHistory {
  if (input.isDemo) {
    return {
      isDemo: true,
      events: [],
      gaps: ['demo'],
      priceChangeCount: 0,
      recordingSince: null,
    }
  }

  const events: ListingHistoryEvent[] = []
  const gaps: ListingHistoryGap[] = []

  const publishedTime = validTime(input.publishedAt)
  const createdTime = validTime(input.createdAt)
  if (publishedTime !== null && input.publishedAt) {
    events.push({ id: `published-${input.publishedAt}`, kind: 'published', at: input.publishedAt })
  } else {
    gaps.push('publication_date_unknown')
  }
  if (createdTime !== null && input.createdAt) {
    // Creation is its own recorded fact; show it alongside publication
    // only when the two moments actually differ, so a listing created
    // and published in one step is not double-counted.
    if (publishedTime === null || createdTime !== publishedTime) {
      events.push({ id: `created-${input.createdAt}`, kind: 'created', at: input.createdAt })
    }
  } else {
    gaps.push('created_date_unknown')
  }

  let priceChangeCount = 0
  let recordingSince: string | null = null
  if (input.priceHistory === undefined) {
    gaps.push('price_history_unavailable')
  } else if (input.priceHistory.length === 0) {
    gaps.push('price_history_empty')
  } else {
    const summary = summarizePriceHistory(input.priceHistory)
    priceChangeCount = summary.changeCount
    recordingSince = summary.recordingSince
    for (const entry of summary.entries) {
      const isInitial = entry.source === 'initial' || entry.oldPrice === null
      events.push({
        id: `price-${entry.id ?? entry.changedAt}-${entry.newPrice}`,
        kind: isInitial ? 'price_initial' : 'price_change',
        at: entry.changedAt,
        oldPrice: entry.oldPrice,
        newPrice: entry.newPrice,
        currency: entry.currency,
        oldCurrency: entry.oldCurrency ?? null,
        percent: isInitial
          ? null
          : priceChangePercent(
              entry.oldPrice,
              entry.newPrice,
              entry.oldCurrency ?? entry.currency,
              entry.currency,
            ),
        source: entry.source,
      })
    }
    if (recordingSince !== null) {
      gaps.push('price_before_recording_unknown')
    } else if (summary.entries.length >= PRICE_HISTORY_DETAIL_LIMIT) {
      gaps.push('price_history_bounded')
    } else {
      gaps.push('price_recording_start_unknown')
    }
  }

  const verifiedTime =
    input.trustVerificationStatus === 'VERIFIED' ? validTime(input.verifiedAt) : null
  if (verifiedTime !== null && input.verifiedAt) {
    events.push({ id: `verified-${input.verifiedAt}`, kind: 'verified', at: input.verifiedAt })
  } else {
    gaps.push('no_verification_recorded')
  }

  // `updatedAt` records that something changed, never what. Show it only
  // when it is a distinct recorded moment: not the creation moment, and
  // not the exact timestamp of an event already on the timeline (that
  // moment is already shown; we do not claim the update was that event).
  const updatedTime = validTime(input.updatedAt)
  if (updatedTime !== null && input.updatedAt) {
    const explained =
      (createdTime !== null && updatedTime <= createdTime) ||
      events.some((event) => Date.parse(event.at) === updatedTime)
    if (!explained) {
      events.push({ id: `last-update-${input.updatedAt}`, kind: 'last_update', at: input.updatedAt })
    }
  }

  gaps.push('unrecorded_changes')

  events.sort((a, b) => {
    const byTime = Date.parse(b.at) - Date.parse(a.at)
    if (byTime !== 0) return byTime
    return KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
  })

  return { isDemo: false, events, gaps, priceChangeCount, recordingSince }
}

/**
 * Pre-migration grace for `properties.published_at`: the extended select
 * fails with a missing-column error and callers retry without it, so
 * `publishedAt` stays honestly absent instead of breaking the catalog.
 */
export function isPublishedAtMissingError(error: unknown): boolean {
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null
  const message =
    isRecord(error) && typeof error.message === 'string'
      ? error.message
      : typeof error === 'string'
        ? error
        : ''
  if (!message.includes('published_at')) return false
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : ''
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /does not exist|schema cache|could not find/i.test(message)
  )
}
