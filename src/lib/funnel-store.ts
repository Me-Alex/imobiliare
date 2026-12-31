/**
 * Aggregate D1 storage for funnel counters (Phase 87).
 *
 * One row per (day, event) with a counter — never one row per event,
 * never an identifier — self-provisioned idempotently on first use,
 * like ClientErrorAggregate (Phase 29). No Supabase migration: the
 * queue stays at 32 and nothing here needs applying by hand.
 *
 * No D1 binding (local dev / unconfigured): honest log-only. The admin
 * view reports null counts — never a fabricated zero funnel.
 */
import {
  FUNNEL_EVENTS,
  FUNNEL_WINDOW_DAYS,
  funnelDayBucket,
  type FunnelEvent,
} from './funnel-analytics'

export interface FunnelD1 {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
      run(): Promise<unknown>
    }
    run(): Promise<unknown>
  }
}

export interface FunnelSummary {
  state: 'd1' | 'log-only' | 'unavailable'
  windowDays: number
  /** Per-event aggregate counts; null when not stored. */
  counts: Record<FunnelEvent, number | null>
}

const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS FunnelDailyCount (
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event)
)`

let provisioned: Promise<void> | null = null

function ensureTable(d1: FunnelD1): Promise<void> {
  provisioned ??= d1.prepare(CREATE_TABLE_SQL).run().then(() => undefined).catch((error: unknown) => {
    provisioned = null
    throw error
  })
  return provisioned
}

/** Test-only: forget provisioning state between fake-D1 cases. */
export function resetFunnelProvisioningForTests(): void {
  provisioned = null
}

async function resolveD1Binding(): Promise<FunnelD1 | null> {
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare')
    const { env } = getCloudflareContext()
    return (env as unknown as { DB?: FunnelD1 }).DB ?? null
  } catch {
    return null
  }
}

export interface FunnelStoreDeps {
  d1?: FunnelD1 | null
  now?: number
}

const nullCounts = (): Record<FunnelEvent, number | null> =>
  Object.fromEntries(FUNNEL_EVENTS.map((event) => [event, null])) as Record<FunnelEvent, number | null>

/** Increment one aggregate counter. Never throws to the caller. */
export async function recordFunnelEvent(
  event: FunnelEvent,
  deps: FunnelStoreDeps = {},
): Promise<'d1' | 'log-only'> {
  const now = deps.now ?? Date.now()
  const d1 = deps.d1 !== undefined ? deps.d1 : await resolveD1Binding()
  if (!d1) return 'log-only'
  try {
    await ensureTable(d1)
    await d1
      .prepare(
        `INSERT INTO FunnelDailyCount (day, event, count) VALUES (?1, ?2, 1)
         ON CONFLICT(day, event) DO UPDATE SET count = count + 1`,
      )
      .bind(funnelDayBucket(now), event)
      .run()
    // Retention: drop buckets outside the window (table is tiny:
    // <= 31 days x 5 events). Deterministic, no sampling.
    const cutoff = funnelDayBucket(now - FUNNEL_WINDOW_DAYS * 24 * 60 * 60 * 1000)
    await d1.prepare('DELETE FROM FunnelDailyCount WHERE day < ?1').bind(cutoff).run().catch(() => undefined)
    return 'd1'
  } catch (error) {
    console.error('[funnel] D1 store failed:', error)
    return 'log-only'
  }
}

export async function readFunnelSummary(deps: FunnelStoreDeps = {}): Promise<FunnelSummary> {
  const now = deps.now ?? Date.now()
  const d1 = deps.d1 !== undefined ? deps.d1 : await resolveD1Binding()
  if (!d1) return { state: 'log-only', windowDays: FUNNEL_WINDOW_DAYS, counts: nullCounts() }
  try {
    await ensureTable(d1)
    const since = funnelDayBucket(now - (FUNNEL_WINDOW_DAYS - 1) * 24 * 60 * 60 * 1000)
    const { results } = await d1
      .prepare('SELECT event, COALESCE(SUM(count), 0) AS total FROM FunnelDailyCount WHERE day >= ?1 GROUP BY event')
      .bind(since)
      .all<{ event: string; total: number }>()
    const counts = Object.fromEntries(
      FUNNEL_EVENTS.map((event) => [event, 0]),
    ) as Record<FunnelEvent, number>
    for (const row of results) {
      if ((FUNNEL_EVENTS as readonly string[]).includes(row.event)) {
        counts[row.event as FunnelEvent] = Number(row.total) || 0
      }
    }
    return { state: 'd1', windowDays: FUNNEL_WINDOW_DAYS, counts }
  } catch (error) {
    console.error('[funnel] D1 summary failed:', error)
    return { state: 'unavailable', windowDays: FUNNEL_WINDOW_DAYS, counts: nullCounts() }
  }
}
