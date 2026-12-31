import { describe, expect, it } from 'vitest'
import {
  healthProblems,
  isPng,
  normalizeBaseUrl,
  robotsProblems,
  runLiveSmoke,
  sitemapProblems,
  type SmokeFetch,
  type SmokeResponse,
} from './live-smoke'

function response(
  status: number,
  body: string | Uint8Array,
  headers: Record<string, string> = {},
): SmokeResponse {
  const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body
  return {
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    text: async () => new TextDecoder().decode(bytes),
    arrayBuffer: async () => bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer,
  }
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

function healthyFetch(overrides: Record<string, SmokeResponse> = {}): SmokeFetch {
  return async (url) => {
    const path = new URL(url).pathname + new URL(url).search
    if (overrides[path]) return overrides[path]
    if (path === '/api/health') {
      return response(200, JSON.stringify({
        status: 'ok',
        checks: [{ name: 'NEXT_PUBLIC_SUPABASE_URL', state: 'ok', required: true }],
      }))
    }
    if (path === '/opengraph-image') return response(200, PNG, { 'content-type': 'image/png' })
    if (path === '/sitemap.xml') {
      return response(200, '<urlset><url><loc>https://example.ro/proprietati</loc></url></urlset>')
    }
    if (path === '/robots.txt') {
      return response(200, 'User-Agent: *\nDisallow: /api/\nSitemap: https://example.ro/sitemap.xml\n')
    }
    if (path === '/api/admin/dashboard') return response(401, '{"error":"Unauthorized"}')
    if (path === '/?page=calculator') {
      return response(307, '', { location: '/calculator-ipotecar' })
    }
    if (['/termeni', '/confidentialitate', '/login'].includes(path)) {
      return response(200, '<meta name="robots" content="noindex, nofollow"> HQS')
    }
    return response(200, '<html>HQS Imobiliare</html>')
  }
}

describe('runLiveSmoke (Phase 78, mock fetch — not a live pass)', () => {
  it('passes every check against a healthy mock deployment', async () => {
    const report = await runLiveSmoke('https://example.ro/', healthyFetch())
    expect(report.baseUrl).toBe('https://example.ro')
    expect(report.failed).toBe(0)
    expect(report.ok).toBe(true)
    expect(report.passed).toBe(report.results.length)
  })

  it('reports health misconfiguration by variable name and keeps going', async () => {
    const report = await runLiveSmoke('https://example.ro', healthyFetch({
      '/api/health': response(503, JSON.stringify({
        status: 'misconfigured',
        checks: [
          { name: 'NEXT_PUBLIC_SUPABASE_URL', state: 'missing', required: true },
          { name: 'RESEND_API_KEY', state: 'missing', required: false },
        ],
      })),
    }))
    expect(report.ok).toBe(false)
    const health = report.results.find((r) => r.id === 'health')
    expect(health?.ok).toBe(false)
    expect(health?.detail).toContain('NEXT_PUBLIC_SUPABASE_URL is missing (required)')
    expect(health?.detail).not.toContain('RESEND_API_KEY')
    // Other checks still ran and passed.
    expect(report.passed).toBeGreaterThan(0)
  })

  it('fails when the sitemap leaks draft/login routes or OG is not a PNG', async () => {
    const report = await runLiveSmoke('https://example.ro', healthyFetch({
      '/sitemap.xml': response(200, '<urlset><url><loc>https://example.ro/proprietati</loc></url><url><loc>https://example.ro/termeni</loc></url></urlset>'),
      '/opengraph-image': response(200, '<html>error</html>', { 'content-type': 'text/html' }),
    }))
    expect(report.results.find((r) => r.id === 'sitemap')?.detail)
      .toContain('sitemap must not list /termeni')
    expect(report.results.find((r) => r.id === 'opengraph-image')?.ok).toBe(false)
  })

  it('a network error is a failure with its message, never a skip', async () => {
    const failing: SmokeFetch = async () => {
      throw new Error('connect ECONNREFUSED')
    }
    const report = await runLiveSmoke('http://localhost:3000', failing)
    expect(report.ok).toBe(false)
    expect(report.passed).toBe(0)
    expect(report.results[0]?.detail).toContain('ECONNREFUSED')
  })

  it('rejects an invalid base URL without fetching', async () => {
    let called = false
    const report = await runLiveSmoke('not a url', async () => {
      called = true
      return response(200, 'HQS')
    })
    expect(called).toBe(false)
    expect(report.ok).toBe(false)
    expect(report.results[0]?.id).toBe('base-url')
  })
})

describe('live-smoke pure helpers (Phase 78)', () => {
  it('normalizeBaseUrl keeps only http(s) origins', () => {
    expect(normalizeBaseUrl('https://example.ro/path?x=1')).toBe('https://example.ro')
    expect(normalizeBaseUrl('ftp://example.ro')).toBeNull()
    expect(normalizeBaseUrl('')).toBeNull()
  })

  it('isPng / healthProblems / sitemapProblems / robotsProblems', () => {
    expect(isPng(PNG)).toBe(true)
    expect(isPng(new Uint8Array([1, 2, 3, 4, 5]))).toBe(false)
    expect(healthProblems({ status: 'ok', checks: [] })).toEqual([])
    expect(healthProblems(null)).toHaveLength(1)
    expect(sitemapProblems('<urlset>/proprietati</urlset>')).toEqual([])
    expect(robotsProblems('Disallow: /api/\nSitemap: x')).toEqual([])
    expect(robotsProblems('User-Agent: *')).toHaveLength(2)
  })
})
