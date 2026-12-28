/**
 * Price-history recording (Phase 5 slice 2).
 *
 * Canonical store: Supabase `property_price_history`, written ONLY by the
 * `record_property_price_change` DB trigger on `public.properties`
 * (migration `20261228130000_property_price_history.sql`). The app never
 * inserts history rows itself, so every price write path — create, owner/
 * agent edit, admin edit, service import — is recorded exactly once.
 *
 * Honesty rules, same as earlier slices:
 * - Recording starts when the migration is applied. Existing listings get
 *   one `initial` baseline row (current price, dated at the listing's
 *   created_at); nothing before that is known or invented.
 * - Pre-migration (table absent) every read degrades to "no history":
 *   the detail page keeps its current "Indisponibil" state.
 * - Demo/D1-legacy listings have no history rows and never get fake ones.
 */

export type PriceHistorySource = 'initial' | 'update' | 'admin' | 'import'

export const PRICE_HISTORY_SOURCES: readonly PriceHistorySource[] = [
  'initial',
  'update',
  'admin',
  'import',
]

export interface PriceHistoryEntry {
  id?: string
  /** Null only for the initial baseline row. */
  oldPrice: number | null
  newPrice: number
  /** Currency of newPrice. */
  currency: string
  /** Currency of oldPrice when it differed; null/absent = same as currency. */
  oldCurrency?: string | null
  changedAt: string
  source: PriceHistorySource
}

/** Last-change summary carried on catalog/compare/favorite payloads. */
export interface PriceChangeSummary {
  /** When the most recent recorded price change happened. */
  priceLastChangeAt: string
  /** Price before that change. */
  previousPrice: number
  previousCurrency: string
  /** Signed % change of the last change; null across a currency switch. */
  priceChangePercent: number | null
}

export interface PriceHistorySummary {
  /** Entries considered (bounded read), newest first. */
  entries: PriceHistoryEntry[]
  /** Non-initial entries in the bounded read. */
  changeCount: number
  /** True when the only recorded row is the initial baseline. */
  onlyInitial: boolean
  /** Date of the initial baseline when present in the read, else null. */
  recordingSince: string | null
  /** Most recent change, or null when none recorded. */
  lastChange: (PriceChangeSummary & { newPrice: number; currency: string }) | null
}

/** Detail reads are bounded; older changes beyond this are not shown. */
export const PRICE_HISTORY_DETAIL_LIMIT = 50
/** Catalog summary reads are bounded across the whole page of listings. */
export const PRICE_HISTORY_CATALOG_LIMIT = 1000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function isSource(value: unknown): value is PriceHistorySource {
  return typeof value === 'string' && (PRICE_HISTORY_SOURCES as readonly string[]).includes(value)
}

/**
 * Map one `property_price_history` row (snake_case, numeric may arrive as
 * string) to the app shape. Returns null for rows that cannot be shown
 * honestly (no valid new price or date) instead of guessing.
 */
export function priceHistoryEntryFromRow(row: unknown): PriceHistoryEntry | null {
  if (!isRecord(row)) return null
  const newPrice = finiteNumber(row.new_price)
  const changedAt = typeof row.changed_at === 'string' ? row.changed_at : null
  if (newPrice === null || newPrice < 0 || !changedAt || !Number.isFinite(Date.parse(changedAt))) {
    return null
  }
  const oldPrice = finiteNumber(row.old_price)
  return {
    id: typeof row.id === 'string' ? row.id : undefined,
    oldPrice: oldPrice !== null && oldPrice >= 0 ? oldPrice : null,
    newPrice,
    currency: typeof row.currency === 'string' && row.currency ? row.currency : 'EUR',
    oldCurrency:
      typeof row.old_currency === 'string' && row.old_currency ? row.old_currency : null,
    changedAt,
    source: isSource(row.source) ? row.source : 'update',
  }
}

/** Newest first, invalid rows dropped, bounded. Input order is not trusted. */
export function normalizePriceHistory(
  rows: unknown,
  limit: number = PRICE_HISTORY_DETAIL_LIMIT,
): PriceHistoryEntry[] {
  if (!Array.isArray(rows)) return []
  return rows
    .map(priceHistoryEntryFromRow)
    .filter((entry): entry is PriceHistoryEntry => entry !== null)
    .sort((a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt))
    .slice(0, Math.max(0, limit))
}

/**
 * Signed percent change old → new. Null when it cannot be stated honestly:
 * missing/zero old price, or the currency changed with the price.
 */
export function priceChangePercent(
  oldPrice: number | null | undefined,
  newPrice: number,
  oldCurrency?: string | null,
  newCurrency?: string | null,
): number | null {
  if (oldPrice === null || oldPrice === undefined || !Number.isFinite(oldPrice) || oldPrice <= 0) {
    return null
  }
  if (!Number.isFinite(newPrice) || newPrice < 0) return null
  if (oldCurrency && newCurrency && oldCurrency !== newCurrency) return null
  return ((newPrice - oldPrice) / oldPrice) * 100
}

function summaryFromEntry(
  entry: PriceHistoryEntry,
): PriceHistorySummary['lastChange'] {
  if (entry.oldPrice === null) return null
  const previousCurrency = entry.oldCurrency ?? entry.currency
  return {
    priceLastChangeAt: entry.changedAt,
    previousPrice: entry.oldPrice,
    previousCurrency,
    priceChangePercent: priceChangePercent(
      entry.oldPrice,
      entry.newPrice,
      previousCurrency,
      entry.currency,
    ),
    newPrice: entry.newPrice,
    currency: entry.currency,
  }
}

/**
 * Summarize a bounded, newest-first history read. `recordingSince` is set
 * only when the initial baseline is inside the read — with more changes
 * than the bound, the oldest shown row is not claimed as the start.
 */
export function summarizePriceHistory(entries: PriceHistoryEntry[]): PriceHistorySummary {
  const sorted = [...entries].sort(
    (a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt),
  )
  const initial = sorted.find((entry) => entry.source === 'initial') ?? null
  const changes = sorted.filter((entry) => entry.source !== 'initial' && entry.oldPrice !== null)
  const latest = changes[0]
  return {
    entries: sorted,
    changeCount: changes.length,
    onlyInitial: sorted.length > 0 && changes.length === 0,
    recordingSince: initial ? initial.changedAt : null,
    lastChange: latest ? summaryFromEntry(latest) : null,
  }
}

/**
 * Latest-change summary from catalog rows grouped per property. Rows arrive
 * newest-first across all listings and the read is bounded, so a listing
 * whose last change fell outside the bound simply gets no summary — never
 * a wrong one. The first non-initial row seen per property is its latest
 * recorded change within the read.
 */
export function lastChangeSummariesByProperty(
  rows: unknown,
): Map<string, PriceChangeSummary> {
  const summaries = new Map<string, PriceChangeSummary>()
  if (!Array.isArray(rows)) return summaries
  for (const row of rows) {
    if (!isRecord(row) || typeof row.property_id !== 'string') continue
    if (summaries.has(row.property_id)) continue
    const entry = priceHistoryEntryFromRow(row)
    if (!entry || entry.source === 'initial' || entry.oldPrice === null) continue
    const summary = summaryFromEntry(entry)
    if (summary) {
      summaries.set(row.property_id, {
        priceLastChangeAt: summary.priceLastChangeAt,
        previousPrice: summary.previousPrice,
        previousCurrency: summary.previousCurrency,
        priceChangePercent: summary.priceChangePercent,
      })
    }
  }
  return summaries
}

export interface RecentPriceCut {
  changedAt: string
  previousPrice: number
  percent: number
  daysAgo: number
}

/**
 * A recorded price cut inside the window, for the workbench stale queue:
 * "already reduced recently, still no demand" is a different conversation
 * than "never touched". Null when there is no summary, the last change was
 * not a cut, or it is older than the window.
 */
export function recentPriceCut(
  summary: Partial<PriceChangeSummary> | null | undefined,
  now: Date = new Date(),
  withinDays = 30,
): RecentPriceCut | null {
  if (!summary?.priceLastChangeAt) return null
  const percent = summary.priceChangePercent
  if (percent === null || percent === undefined || percent >= 0) return null
  const changedMs = Date.parse(summary.priceLastChangeAt)
  if (!Number.isFinite(changedMs)) return null
  const daysAgo = Math.floor((now.getTime() - changedMs) / (24 * 60 * 60 * 1000))
  if (daysAgo < 0 || daysAgo > withinDays) return null
  return {
    changedAt: summary.priceLastChangeAt,
    previousPrice: summary.previousPrice ?? 0,
    percent,
    daysAgo,
  }
}

/**
 * Pre-migration grace: the history table does not exist yet (PostgREST
 * schema-cache miss / Postgres undefined-table). Callers treat this as
 * "no history recorded" and keep the honest Indisponibil state.
 */
export function isPriceHistoryMissingError(error: unknown): boolean {
  const message =
    isRecord(error) && typeof error.message === 'string'
      ? error.message
      : typeof error === 'string'
        ? error
        : ''
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : ''
  if (!message.includes('property_price_history')) return false
  return (
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    code === '42P01' ||
    /does not exist|schema cache|could not find/i.test(message)
  )
}

export const PRICE_HISTORY_SOURCE_LABELS: Record<PriceHistorySource, string> = {
  initial: 'Preț inițial înregistrat',
  update: 'Modificat în anunț',
  admin: 'Modificat de administrator',
  import: 'Actualizat prin import',
}
