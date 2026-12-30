import { describe, expect, it } from 'vitest'
import {
  clientErrorFingerprint,
  parseClientErrorReport,
  scrubDigest,
  scrubErrorName,
  scrubRoute,
} from './client-error-report'
import {
  readClientErrorSummary,
  recordClientError,
  resetClientErrorProvisioningForTests,
  type ClientErrorD1,
} from './client-error-store'

describe('scrubbing (allow-list, not free text)', () => {
  it('replaces identifiers and drops query/hash from routes', () => {
    expect(scrubRoute('/proprietati/3f8a2c1e-1234-4abc-8def-0123456789ab?email=a@b.ro#x'))
      .toBe('/proprietati/:id')
    expect(scrubRoute('/cont/12345')).toBe('/cont/:id')
    expect(scrubRoute('/cautare/ion.popescu@example.com')).toBe('/cautare/:id')
    expect(scrubRoute('/proprietati/apartament-floreasca')).toBe('/proprietati/apartament-floreasca')
    expect(scrubRoute(undefined)).toBe('/')
    expect(scrubRoute('/' + 'a/'.repeat(20))).toBe('/a/a/a/a/a/a/a/a')
  })

  it('allow-lists error names and digests', () => {
    expect(scrubErrorName('TypeError')).toBe('TypeError')
    expect(scrubErrorName('Error: Ion Popescu 0722000000')).toBe('Error')
    expect(scrubDigest('abc123_-XYZ')).toBe('abc123_-XYZ')
    expect(scrubDigest('a@b.ro')).toBeNull()
    expect(scrubDigest('x'.repeat(65))).toBeNull()
  })

  it('drops message/stack/PII fields instead of storing them', () => {
    const report = parseClientErrorReport({
      kind: 'render',
      errorName: 'TypeError',
      route: '/proprietati/x?token=secret',
      digest: 'd1',
      message: 'failed for ion@example.com',
      stack: 'at foo (ion@example.com)',
      email: 'ion@example.com',
    })
    expect(report).toEqual({ kind: 'render', errorName: 'TypeError', route: '/proprietati/x', digest: 'd1' })
    expect(JSON.stringify(report)).not.toContain('ion@example.com')
    expect(JSON.stringify(report)).not.toContain('secret')
  })

  it('rejects unknown kinds and non-objects', () => {
    expect(parseClientErrorReport({ kind: 'custom' })).toBeNull()
    expect(parseClientErrorReport(null)).toBeNull()
    expect(parseClientErrorReport([1])).toBeNull()
  })

  it('fingerprints collapse identical failures', () => {
    const a = parseClientErrorReport({ kind: 'global', errorName: 'RangeError', route: '/x/1' })!
    const b = parseClientErrorReport({ kind: 'global', errorName: 'RangeError', route: '/x/2' })!
    expect(clientErrorFingerprint(a)).toBe(clientErrorFingerprint(b))
  })
})

/** In-memory fake honouring the aggregate upsert + summary contract. */
function fakeD1() {
  const rows = new Map<string, Record<string, unknown>>()
  const statements: string[] = []
  const d1: ClientErrorD1 = {
    prepare(query: string) {
      statements.push(query)
      return {
        bind(...values: unknown[]) {
          return {
            async first<T>() {
              const since = Number(values[0])
              const live = [...rows.values()].filter((r) => Number(r.lastSeenAt) >= since)
              return {
                total: live.reduce((sum, r) => sum + Number(r.count), 0),
                distinctCount: live.length,
              } as T
            },
            async all<T>() {
              const since = Number(values[0])
              const results = [...rows.values()]
                .filter((r) => Number(r.lastSeenAt) >= since)
                .sort((a, b) => Number(b.lastSeenAt) - Number(a.lastSeenAt))
              return { results: results as T[] }
            },
            async run() {
              if (query.includes('INSERT INTO ClientErrorAggregate')) {
                const [fingerprint, kind, errorName, route, digest, now] = values
                const existing = rows.get(String(fingerprint))
                if (existing) {
                  existing.count = Number(existing.count) + 1
                  existing.lastSeenAt = now
                } else {
                  rows.set(String(fingerprint), {
                    kind, errorName, route, digest, count: 1, firstSeenAt: now, lastSeenAt: now,
                  })
                }
              }
              return {}
            },
          }
        },
        async run() { return {} },
      }
    },
  }
  return { d1, rows, statements }
}

describe('client error store', () => {
  it('aggregates counts in D1, provisions idempotently, stores no PII fields', async () => {
    resetClientErrorProvisioningForTests()
    const { d1, rows, statements } = fakeD1()
    const report = parseClientErrorReport({
      kind: 'render', errorName: 'TypeError', route: '/proprietati/123', digest: 'd9',
      message: 'ion@example.com',
    })!
    expect(await recordClientError(report, { d1, now: 1_000 })).toBe('d1')
    expect(await recordClientError(report, { d1, now: 2_000 })).toBe('d1')
    expect(statements.some((sql) => sql.includes('CREATE TABLE IF NOT EXISTS ClientErrorAggregate'))).toBe(true)
    expect(rows.size).toBe(1)
    expect(JSON.stringify([...rows.values()])).not.toContain('ion@example.com')

    const summary = await readClientErrorSummary({ d1, now: 3_000 })
    expect(summary).toMatchObject({ state: 'd1', totalReports: 2, distinctFingerprints: 1 })
    expect(summary.recent[0]).toMatchObject({ route: '/proprietati/:id', count: 2, lastSeenAt: 2_000 })
  })

  it('without D1 is honest log-only with null counts, never fake zero', async () => {
    const report = parseClientErrorReport({ kind: 'global' })!
    expect(await recordClientError(report, { d1: null })).toBe('log-only')
    expect(await readClientErrorSummary({ d1: null })).toEqual({
      state: 'log-only', windowDays: 30, totalReports: null, distinctFingerprints: null, recent: [],
    })
  })

  it('D1 failure degrades to log-only / unavailable, never throws', async () => {
    resetClientErrorProvisioningForTests()
    const failing: ClientErrorD1 = {
      prepare() {
        return {
          bind() {
            return {
              async first() { throw new Error('down') },
              async all() { throw new Error('down') },
              async run() { throw new Error('down') },
            }
          },
          async run() { throw new Error('down') },
        }
      },
    }
    const report = parseClientErrorReport({ kind: 'render' })!
    expect(await recordClientError(report, { d1: failing })).toBe('log-only')
    resetClientErrorProvisioningForTests()
    expect((await readClientErrorSummary({ d1: failing })).state).toBe('unavailable')
  })
})
