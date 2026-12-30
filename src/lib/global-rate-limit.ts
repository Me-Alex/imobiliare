/**
 * Global (cross-isolate) rate limiting backed by Cloudflare D1.
 *
 * The per-isolate limiter in `rate-limit.ts` multiplies its effective limit
 * by the number of Worker isolates an attacker can reach. This module keeps
 * fixed-window counters in D1 instead, so every isolate increments the same
 * row. The table is provisioned idempotently on first use, like the alert
 * runner's tables — D1 schema is never auto-applied anywhere else.
 *
 * Keys are `route:windowStart:sha256(ip)` — the raw IP is never stored.
 *
 * Failure policy (per route, decided by the caller):
 *   - No D1 binding (local dev / unconfigured): in-memory fallback. The
 *     limit still applies, just per-process, which is all a dev box needs.
 *   - Binding present but D1 errors:
 *       * `closed` for cost-bearing routes (AI generation, valuation,
 *         geocoding against a third-party quota): an unbounded window
 *         during a D1 outage costs real money / quota, and each of these
 *         routes has an honest unavailable state. The caller returns 503.
 *       * `memory` for cheap write routes (contact, newsletter, leads,
 *         appointments): losing a real lead because the limiter is down is
 *         worse than briefly falling back to the per-isolate cap, which
 *         still bounds casual floods.
 */

import { createIpRateLimiter, getClientIp, type RateLimitResult } from './rate-limit'

export type RateLimitFailureMode = 'closed' | 'memory'

export interface GlobalRateLimitOptions {
  /** Stable route identifier, part of the bucket key. */
  route: string
  windowMs: number
  max: number
  onStoreFailure: RateLimitFailureMode
  /**
   * Bucket identity override (Phase 48: per-API-key limits). Hashed
   * into the bucket key exactly like the IP; the raw value is never
   * stored. Defaults to the client IP.
   */
  identity?: string
}

export interface GlobalRateLimitResult extends RateLimitResult {
  /** Which store decided: shared D1, per-isolate memory, or fail-closed. */
  store: 'd1' | 'memory' | 'unavailable'
}

/** Minimal structural subset of the D1 binding this module needs. */
export interface RateLimitD1 {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>
      run(): Promise<unknown>
    }
    run(): Promise<unknown>
  }
}

// ---------------------------------------------------------------------------
// Pure fixed-window logic (unit-tested without D1)
// ---------------------------------------------------------------------------

export function fixedWindowStart(now: number, windowMs: number): number {
  return Math.floor(now / windowMs) * windowMs
}

export function evaluateFixedWindow(
  count: number,
  max: number,
  now: number,
  windowMs: number,
): RateLimitResult {
  const resetMs = Math.max(0, fixedWindowStart(now, windowMs) + windowMs - now)
  return {
    limited: count > max,
    remaining: Math.max(0, max - count),
    resetMs,
  }
}

/**
 * What to do when the shared store cannot decide. `bindingPresent` separates
 * "not deployed on Workers" (memory is the intended store) from "deployed
 * but D1 is failing" (the caller's failure mode applies).
 */
export function resolveStoreFailure(
  mode: RateLimitFailureMode,
  bindingPresent: boolean,
): 'memory' | 'unavailable' {
  if (!bindingPresent) return 'memory'
  return mode === 'closed' ? 'unavailable' : 'memory'
}

export async function hashClientKey(route: string, windowStart: number, ip: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${route}:${ip}`),
  )
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
  return `${route}:${windowStart}:${hex}`
}

// ---------------------------------------------------------------------------
// D1 store
// ---------------------------------------------------------------------------

const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS RateLimitBucket (
  bucketKey TEXT PRIMARY KEY,
  route TEXT NOT NULL,
  windowStart INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  expiresAt INTEGER NOT NULL
)`
const CREATE_INDEX_SQL =
  'CREATE INDEX IF NOT EXISTS RateLimitBucket_expiresAt_idx ON RateLimitBucket (expiresAt)'

// Provision once per isolate; a failed attempt is retried on the next request
// rather than cached as permanently broken.
let provisioned: Promise<void> | null = null

function ensureTable(d1: RateLimitD1): Promise<void> {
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
export function resetRateLimitProvisioningForTests(): void {
  provisioned = null
}

async function incrementBucket(
  d1: RateLimitD1,
  options: GlobalRateLimitOptions,
  ip: string,
  now: number,
): Promise<RateLimitResult> {
  const windowStart = fixedWindowStart(now, options.windowMs)
  const bucketKey = await hashClientKey(options.route, windowStart, ip)
  await ensureTable(d1)
  // Single atomic upsert: concurrent isolates cannot lose an increment.
  const row = await d1
    .prepare(
      `INSERT INTO RateLimitBucket (bucketKey, route, windowStart, count, expiresAt)
       VALUES (?1, ?2, ?3, 1, ?4)
       ON CONFLICT(bucketKey) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(bucketKey, options.route, windowStart, windowStart + options.windowMs)
    .first<{ count: number }>()
  if (!row || typeof row.count !== 'number') {
    throw new Error('Rate limit bucket upsert returned no count')
  }
  // Opportunistic cleanup of expired buckets, sampled so the common path
  // stays a single query. Expired rows are inert either way (new windows
  // hash to new keys); this only bounds table growth.
  if (Math.random() < 0.01) {
    await d1
      .prepare('DELETE FROM RateLimitBucket WHERE expiresAt < ?1')
      .bind(now)
      .run()
      .catch(() => undefined)
  }
  return evaluateFixedWindow(row.count, options.max, now, options.windowMs)
}

async function resolveD1Binding(): Promise<RateLimitD1 | null> {
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare')
    const { env } = getCloudflareContext()
    return (env as unknown as { DB?: RateLimitD1 }).DB ?? null
  } catch {
    // No Cloudflare request context (local Node dev, tests).
    return null
  }
}

// ---------------------------------------------------------------------------
// Memory fallback (local dev, and cheap routes during a D1 outage)
// ---------------------------------------------------------------------------

const memoryLimiters = new Map<string, ReturnType<typeof createIpRateLimiter>>()

function memoryCheck(options: GlobalRateLimitOptions, ip: string): RateLimitResult {
  const key = `${options.route}:${options.windowMs}:${options.max}`
  let limiter = memoryLimiters.get(key)
  if (!limiter) {
    limiter = createIpRateLimiter({ windowMs: options.windowMs, max: options.max })
    memoryLimiters.set(key, limiter)
  }
  return limiter.check(ip)
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export interface GlobalRateLimitDeps {
  /** Inject a D1 (or explicit null for "no binding") in tests. */
  d1?: RateLimitD1 | null
  now?: number
}

export async function checkGlobalRateLimit(
  request: Request,
  options: GlobalRateLimitOptions,
  deps: GlobalRateLimitDeps = {},
): Promise<GlobalRateLimitResult> {
  const ip = options.identity ?? getClientIp(request)
  const now = deps.now ?? Date.now()
  const d1 = deps.d1 !== undefined ? deps.d1 : await resolveD1Binding()

  if (!d1) {
    return { ...memoryCheck(options, ip), store: 'memory' }
  }

  try {
    const result = await incrementBucket(d1, options, ip, now)
    return { ...result, store: 'd1' }
  } catch (error) {
    console.error(`[rate-limit] D1 store failed for ${options.route}:`, error)
    if (resolveStoreFailure(options.onStoreFailure, true) === 'unavailable') {
      return { limited: true, remaining: 0, resetMs: 30_000, store: 'unavailable' }
    }
    return { ...memoryCheck(options, ip), store: 'memory' }
  }
}

/**
 * Response for the fail-closed case: the limiter itself is down, so this is
 * a 503 (retry later), not a 429 (you exceeded the limit).
 */
export function rateLimitUnavailableResponse(): Response {
  return new Response(
    JSON.stringify({
      error: 'Serviciul este temporar indisponibil. Încearcă din nou peste câteva momente.',
    }),
    {
      status: 503,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': '30',
        'Cache-Control': 'no-store',
      },
    },
  )
}
