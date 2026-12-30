import { isPriceHistoryMissingError } from '@/lib/price-history'
import {
  computePriceDrops,
  PRICE_DROP_HISTORY_LIMIT,
  priceDropJoinedRowFromRow,
  type PriceDropBoard,
  type PriceDropJoinedRow,
  type PriceDropWindowDays,
} from '@/lib/price-drops'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

/**
 * Server read for the price-drop board (Phase 57). One bounded
 * newest-first read of recorded changes inside the window, joined to
 * listings that are still PUBLISHED via an inner embed — so the board
 * is never limited by the capped server catalogue, demo listings (app
 * code only, never in the history table) cannot enter, and unpublished
 * listings drop out with their history. `initial` baselines are
 * excluded in the query and again in `computePriceDrops`.
 *
 * A second one-row read finds the earliest recorded change still
 * visible on a published listing, for the recording-start caveat. It
 * is labelled as exactly that, never as the activation date.
 */

export interface PriceDropBoardResult {
  board: PriceDropBoard
  /** More in-window recordings exist beyond the bounded read. */
  truncated: boolean
  historyLimit: number
  /**
   * True when the history table is absent (pre-migration), Supabase is
   * unconfigured, or the read failed. The page then says the board is
   * not available instead of claiming there were no drops.
   */
  unavailable: boolean
  /** Earliest recorded change on a currently published listing, or null. */
  firstRecordedChangeAt: string | null
}

const PRICE_DROP_SELECT =
  'id,property_id,old_price,new_price,currency,old_currency,changed_at,source,' +
  'properties!inner(id,slug,title,zone,city,transaction_type,status)'

export async function getPriceDropBoardServer(
  windowDays: PriceDropWindowDays,
  now: Date = new Date(),
): Promise<PriceDropBoardResult> {
  const empty = computePriceDrops([], windowDays, now)
  if (!isSupabaseConfigured) {
    return {
      board: empty,
      truncated: false,
      historyLimit: PRICE_DROP_HISTORY_LIMIT,
      unavailable: true,
      firstRecordedChangeAt: null,
    }
  }

  const windowStart = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000)
  const [windowRead, firstRead] = await Promise.all([
    supabase
      .from('property_price_history')
      .select(PRICE_DROP_SELECT)
      .neq('source', 'initial')
      .eq('properties.status', 'PUBLISHED')
      .gte('changed_at', windowStart.toISOString())
      .lte('changed_at', now.toISOString())
      .order('changed_at', { ascending: false })
      .limit(PRICE_DROP_HISTORY_LIMIT + 1),
    supabase
      .from('property_price_history')
      .select('changed_at,properties!inner(status)')
      .neq('source', 'initial')
      .eq('properties.status', 'PUBLISHED')
      .order('changed_at', { ascending: true })
      .limit(1),
  ])

  if (windowRead.error || firstRead.error) {
    const error = windowRead.error ?? firstRead.error
    if (error && !isPriceHistoryMissingError(error)) {
      console.warn('Price-drop board unavailable:', error.message)
    }
    return {
      board: empty,
      truncated: false,
      historyLimit: PRICE_DROP_HISTORY_LIMIT,
      unavailable: true,
      firstRecordedChangeAt: null,
    }
  }

  const raw = windowRead.data || []
  const truncated = raw.length > PRICE_DROP_HISTORY_LIMIT
  const rows = raw
    .slice(0, PRICE_DROP_HISTORY_LIMIT)
    .map(priceDropJoinedRowFromRow)
    .filter((row): row is PriceDropJoinedRow => row !== null)

  const firstRow = (firstRead.data || [])[0] as { changed_at?: unknown } | undefined
  const firstRecordedChangeAt =
    firstRow && typeof firstRow.changed_at === 'string' ? firstRow.changed_at : null

  return {
    board: computePriceDrops(rows, windowDays, now),
    truncated,
    historyLimit: PRICE_DROP_HISTORY_LIMIT,
    unavailable: false,
    firstRecordedChangeAt,
  }
}
