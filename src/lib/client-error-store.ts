/**
 * Bounded D1 storage for client error aggregates (Phase 29).
 *
 * One row per fingerprint with a counter — never one row per event — so
 * storage is bounded by distinct failure shapes, further capped by
 * retention (30 days) and a hard row cap enforced on write. The table is
 * provisioned idempotently on first use, like RateLimitBucket.
 *
 * No D1 binding (local dev / unconfigured): honest log-only. The scrubbed
 * aggregate fields go to the Worker log and the admin dashboard reports
 * `log-only` with null counts — never a fabricated zero.
 */

import {
  clientErrorFingerprint,
  type ClientErrorReport,
} from './client-error-report'

export const CLIENT_ERROR_RETENTION_MS = 30 * 24 * 60 * 60 * 1000
export const CLIENT_ERROR_MAX_ROWS = 500
export const CLIENT_ERROR_RECENT_LIMIT = 10

export interface ClientErrorD1 {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
      run(): Promise<unknown>
    }
    run(): Promise<unknown>
  }
}

export interface ClientErrorAggregateRow {
  kind: string
  errorName: string
  route: string
  digest: string | null
  count: number
  lastSeenAt: number
}

export interface ClientErrorSummary {
  state: 'd1' | 'log-only' | 'unavailable'
  windowDays: 30
  /** Total reports in the window; null when not stored (never fake 0). */
  totalReports: number | null
  distinctFingerprints: number | null
  recent: ClientErrorAggregateRow[]
}

const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS ClientErrorAggregate (
  fingerprint TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  errorName TEXT NOT NULL,
  route TEXT NOT NULL,
  digest TEXT,
  count INTEGER NOT NULL DEFAULT 0,
  firstSeenAt INTEGER NOT NULL,
  lastSeenAt INTEGER NOT NULL
)`
const CREATE_INDEX_SQL =
  'CREATE INDEX IF NOT EXISTS ClientErrorAggregate_lastSeenAt_idx ON ClientErrorAggregate (lastSeenAt)'

let provisioned: Promise<void> | null = null

function ensureTable(d1: ClientErrorD1): Promise<void> {
  provisioned ??= (async () => {
    await d1.prepare(CREATE_TABLE_SQL).run()
    await d1.prepare(CREATE_INDEX_SQL).run()
  })().catch((error: unknown) => {
    provisioned = null
    throw error
  })
  return provisioned
}

/** Test-only: forget provisioning state between fake-D1 cases. */
export function resetClientErrorProvisioningForTests(): void {
  provisioned = null
}

async function resolveD1Binding(): Promise<ClientErrorD1 | null> {
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare')
    const { env } = getCloudflareContext()
    return (env as unknown as { DB?: ClientErrorD1 }).DB ?? null
  } catch {
    return null
  }
}

export interface ClientErrorStoreDeps {
  d1?: ClientErrorD1 | null
  now?: number
}

/** Record one report. Returns where it went; never throws to the caller. */
export async function recordClientError(
  report: ClientErrorReport,
  deps: ClientErrorStoreDeps = {},
): Promise<'d1' | 'log-only'> {
  const now = deps.now ?? Date.now()
  const d1 = deps.d1 !== undefined ? deps.d1 : await resolveD1Binding()
  if (!d1) {
    // Scrubbed allow-list fields only — safe for logs by construction.
    console.error('[client-error]', JSON.stringify(report))
    return 'log-only'
  }
  try {
    await ensureTable(d1)
    await d1
      .prepare(
        `INSERT INTO ClientErrorAggregate
           (fingerprint, kind, errorName, route, digest, count, firstSeenAt, lastSeenAt)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6)
         ON CONFLICT(fingerprint) DO UPDATE SET count = count + 1, lastSeenAt = ?6`,
      )
      .bind(clientErrorFingerprint(report), report.kind, report.errorName, report.route, report.digest, now)
      .run()
    // Bounded storage: drop expired rows, then anything beyond the cap
    // (oldest last-seen first). Sampled like the rate limiter's cleanup.
    if (Math.random() < 0.05) {
      await d1
        .prepare('DELETE FROM ClientErrorAggregate WHERE lastSeenAt < ?1')
        .bind(now - CLIENT_ERROR_RETENTION_MS)
        .run()
        .catch(() => undefined)
      await d1
        .prepare(
          `DELETE FROM ClientErrorAggregate WHERE fingerprint IN (
             SELECT fingerprint FROM ClientErrorAggregate
             ORDER BY lastSeenAt DESC LIMIT -1 OFFSET ?1)`,
        )
        .bind(CLIENT_ERROR_MAX_ROWS)
        .run()
        .catch(() => undefined)
    }
    return 'd1'
  } catch (error) {
    console.error('[client-error] D1 store failed:', error)
    console.error('[client-error]', JSON.stringify(report))
    return 'log-only'
  }
}

/** Aggregate for the admin health dashboard. Null counts when not stored. */
export async function readClientErrorSummary(
  deps: ClientErrorStoreDeps = {},
): Promise<ClientErrorSummary> {
  const now = deps.now ?? Date.now()
  const d1 = deps.d1 !== undefined ? deps.d1 : await resolveD1Binding()
  if (!d1) {
    return { state: 'log-only', windowDays: 30, totalReports: null, distinctFingerprints: null, recent: [] }
  }
  try {
    await ensureTable(d1)
    const since = now - CLIENT_ERROR_RETENTION_MS
    const totals = await d1
      .prepare(
        `SELECT COALESCE(SUM(count), 0) AS total, COUNT(*) AS distinctCount
         FROM ClientErrorAggregate WHERE lastSeenAt >= ?1`,
      )
      .bind(since)
      .first<{ total: number; distinctCount: number }>()
    const { results } = await d1
      .prepare(
        `SELECT kind, errorName, route, digest, count, lastSeenAt
         FROM ClientErrorAggregate WHERE lastSeenAt >= ?1
         ORDER BY lastSeenAt DESC LIMIT ?2`,
      )
      .bind(since, CLIENT_ERROR_RECENT_LIMIT)
      .all<ClientErrorAggregateRow>()
    return {
      state: 'd1',
      windowDays: 30,
      totalReports: totals?.total ?? 0,
      distinctFingerprints: totals?.distinctCount ?? 0,
      recent: results,
    }
  } catch (error) {
    console.error('[client-error] D1 summary failed:', error)
    return { state: 'unavailable', windowDays: 30, totalReports: null, distinctFingerprints: null, recent: [] }
  }
}
