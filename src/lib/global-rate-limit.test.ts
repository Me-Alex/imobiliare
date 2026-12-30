import { beforeEach, describe, expect, it } from 'vitest'
import {
  checkGlobalRateLimit,
  evaluateFixedWindow,
  fixedWindowStart,
  hashClientKey,
  rateLimitUnavailableResponse,
  resetRateLimitProvisioningForTests,
  resolveStoreFailure,
  type RateLimitD1,
} from './global-rate-limit'

describe('fixed window logic', () => {
  it('aligns windows to epoch boundaries', () => {
    expect(fixedWindowStart(0, 60_000)).toBe(0)
    expect(fixedWindowStart(59_999, 60_000)).toBe(0)
    expect(fixedWindowStart(60_000, 60_000)).toBe(60_000)
    expect(fixedWindowStart(125_000, 60_000)).toBe(120_000)
  })

  it('allows up to max and limits above it, with reset at window end', () => {
    expect(evaluateFixedWindow(1, 3, 10_000, 60_000)).toEqual({
      limited: false, remaining: 2, resetMs: 50_000,
    })
    expect(evaluateFixedWindow(3, 3, 10_000, 60_000).limited).toBe(false)
    expect(evaluateFixedWindow(4, 3, 10_000, 60_000)).toEqual({
      limited: true, remaining: 0, resetMs: 50_000,
    })
  })
})

describe('bucket keys', () => {
  it('hashes the IP — raw address never appears in the key', async () => {
    const key = await hashClientKey('ai-chat', 120_000, '203.0.113.7')
    expect(key).not.toContain('203.0.113.7')
    expect(key).toMatch(/^ai-chat:120000:[0-9a-f]{64}$/)
  })

  it('separates routes, windows and clients', async () => {
    const base = await hashClientKey('ai-chat', 0, '203.0.113.7')
    expect(await hashClientKey('valuation', 0, '203.0.113.7')).not.toBe(base)
    expect(await hashClientKey('ai-chat', 60_000, '203.0.113.7')).not.toBe(base)
    expect(await hashClientKey('ai-chat', 0, '198.51.100.9')).not.toBe(base)
    expect(await hashClientKey('ai-chat', 0, '203.0.113.7')).toBe(base)
  })
})

describe('failure policy', () => {
  it('no binding always means memory (local dev)', () => {
    expect(resolveStoreFailure('closed', false)).toBe('memory')
    expect(resolveStoreFailure('memory', false)).toBe('memory')
  })

  it('binding present but failing follows the route mode', () => {
    expect(resolveStoreFailure('closed', true)).toBe('unavailable')
    expect(resolveStoreFailure('memory', true)).toBe('memory')
  })
})

/** In-memory fake honouring the upsert contract. */
function fakeD1() {
  const buckets = new Map<string, number>()
  const statements: string[] = []
  const d1: RateLimitD1 = {
    prepare(query: string) {
      statements.push(query)
      return {
        bind(...values: unknown[]) {
          return {
            async first<T>() {
              const key = String(values[0])
              const count = (buckets.get(key) ?? 0) + 1
              buckets.set(key, count)
              return { count } as T
            },
            async run() {
              return {}
            },
          }
        },
        async run() {
          return {}
        },
      }
    },
  }
  return { d1, buckets, statements }
}

const failingD1: RateLimitD1 = {
  prepare() {
    return {
      bind() {
        return {
          async first() { throw new Error('D1 unavailable') },
          async run() { throw new Error('D1 unavailable') },
        }
      },
      async run() { throw new Error('D1 unavailable') },
    }
  },
}

const request = (ip = '203.0.113.7') =>
  new Request('http://localhost/api/ai-chat', { headers: { 'cf-connecting-ip': ip } })

describe('checkGlobalRateLimit', () => {
  beforeEach(() => resetRateLimitProvisioningForTests())

  it('counts in D1 and limits past max within the window', async () => {
    const { d1, buckets, statements } = fakeD1()
    const options = { route: 'ai-chat', windowMs: 60_000, max: 2, onStoreFailure: 'closed' as const }
    const now = 125_000
    expect((await checkGlobalRateLimit(request(), options, { d1, now })).limited).toBe(false)
    expect((await checkGlobalRateLimit(request(), options, { d1, now })).limited).toBe(false)
    const third = await checkGlobalRateLimit(request(), options, { d1, now })
    expect(third).toMatchObject({ limited: true, remaining: 0, store: 'd1', resetMs: 55_000 })
    // Table provisioned idempotently; stored key contains no raw IP.
    expect(statements.some((sql) => sql.includes('CREATE TABLE IF NOT EXISTS RateLimitBucket'))).toBe(true)
    expect([...buckets.keys()].join()).not.toContain('203.0.113.7')
    // A different client and the next window are unaffected.
    expect((await checkGlobalRateLimit(request('198.51.100.9'), options, { d1, now })).limited).toBe(false)
    expect((await checkGlobalRateLimit(request(), options, { d1, now: now + 60_000 })).limited).toBe(false)
  })

  it('falls back to memory when no binding exists', async () => {
    const options = { route: 'contact-test', windowMs: 60_000, max: 1, onStoreFailure: 'closed' as const }
    expect(await checkGlobalRateLimit(request(), options, { d1: null }))
      .toMatchObject({ limited: false, store: 'memory' })
    expect(await checkGlobalRateLimit(request(), options, { d1: null }))
      .toMatchObject({ limited: true, store: 'memory' })
  })

  it('buckets by identity override (per-API-key) without storing it raw', async () => {
    const { d1, buckets } = fakeD1()
    const base = { route: 'agent-api-v1', windowMs: 60_000, max: 1, onStoreFailure: 'memory' as const }
    const now = 125_000
    expect((await checkGlobalRateLimit(request(), { ...base, identity: 'key-a' }, { d1, now })).limited).toBe(false)
    // Same key from another IP still counts against the key bucket.
    expect((await checkGlobalRateLimit(request('198.51.100.9'), { ...base, identity: 'key-a' }, { d1, now })).limited).toBe(true)
    // A different key is unaffected; the raw identity is never a bucket key.
    expect((await checkGlobalRateLimit(request(), { ...base, identity: 'key-b' }, { d1, now })).limited).toBe(false)
    expect([...buckets.keys()].join()).not.toContain('key-a')
  })

  it('fails closed for cost routes when D1 errors', async () => {
    const options = { route: 'valuation', windowMs: 60_000, max: 8, onStoreFailure: 'closed' as const }
    expect(await checkGlobalRateLimit(request(), options, { d1: failingD1 }))
      .toMatchObject({ limited: true, store: 'unavailable' })
  })

  it('falls back to memory for cheap routes when D1 errors', async () => {
    const options = { route: 'newsletter-test', windowMs: 60_000, max: 5, onStoreFailure: 'memory' as const }
    expect(await checkGlobalRateLimit(request(), options, { d1: failingD1 }))
      .toMatchObject({ limited: false, store: 'memory' })
  })
})

describe('rateLimitUnavailableResponse', () => {
  it('is an honest 503 with Retry-After, not a 429', async () => {
    const response = rateLimitUnavailableResponse()
    expect(response.status).toBe(503)
    expect(response.headers.get('Retry-After')).toBe('30')
    const body = await response.json() as { error: string }
    expect(body.error).toContain('temporar indisponibil')
  })
})
