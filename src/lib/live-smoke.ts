/**
 * Live verification smoke (Phase 78, preparation).
 *
 * Automated post-deploy checks against a base URL argument: public
 * routes, /api/health, /opengraph-image, sitemap, robots, noindex
 * drafts/login, anonymous admin rejection, legacy redirect.
 *
 * Honesty rules:
 * - Pure logic + injected fetch: unit tests run against a mock and
 *   never touch the network. A green unit suite is NOT a live pass.
 * - Every check reports pass/fail with the observed status/detail;
 *   a network error is a failure with its message, never a skip
 *   dressed as success, and one failure never stops the rest.
 * - Health detail names missing required variables only (the
 *   endpoint itself returns names/states, never values).
 * - This verifies the deployed build serves these surfaces; it does
 *   not verify auth round-trips, email delivery, or data correctness
 *   (docs/auth-runbook.md, docs/email-scheduler-runbook.md).
 */

export interface SmokeResponse {
  status: number
  headers: { get(name: string): string | null }
  text(): Promise<string>
  arrayBuffer(): Promise<ArrayBuffer>
}

export type SmokeFetch = (
  url: string,
  init?: { redirect?: 'manual' | 'follow' },
) => Promise<SmokeResponse>

export interface SmokeCheckResult {
  id: string
  path: string
  ok: boolean
  detail: string
}

export interface SmokeReport {
  baseUrl: string
  /** True only when every check passed against that base URL. */
  ok: boolean
  passed: number
  failed: number
  results: SmokeCheckResult[]
}

/** Public routes that must render 200 with HQS branding (subset of e2e/public-smoke.spec.ts + EN/agents/guides). */
export const SMOKE_PUBLIC_ROUTES = [
  '/',
  '/proprietati',
  '/zone',
  '/agenti',
  '/ghiduri',
  '/calculator-ipotecar',
  '/evaluare',
  '/contact',
  '/en',
] as const

/** Draft/legal + auth routes that must stay noindex until finished. */
export const SMOKE_NOINDEX_ROUTES = ['/termeni', '/confidentialitate', '/login'] as const

/** Paths that must never appear in the sitemap. */
export const SMOKE_SITEMAP_FORBIDDEN = ['/termeni', '/confidentialitate', '/login', '/admin'] as const

export function normalizeBaseUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim())
    if (!['http:', 'https:'].includes(url.protocol)) return null
    return url.origin
  } catch {
    return null
  }
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47]

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length > PNG_MAGIC.length
    && PNG_MAGIC.every((byte, index) => bytes[index] === byte)
}

interface HealthBody {
  status?: unknown
  checks?: Array<{ name?: unknown; state?: unknown; required?: unknown }>
}

/** Missing/invalid required variable NAMES from a health body (never values). */
export function healthProblems(body: unknown): string[] {
  if (!body || typeof body !== 'object') return ['health body is not a JSON object']
  const { status, checks } = body as HealthBody
  const problems: string[] = []
  if (status !== 'ok') problems.push(`health status is ${JSON.stringify(status)}, expected "ok"`)
  if (!Array.isArray(checks)) {
    problems.push('health checks array is missing')
    return problems
  }
  for (const check of checks) {
    if (check.required === true && check.state !== 'ok') {
      problems.push(`${String(check.name)} is ${String(check.state)} (required)`)
    }
  }
  return problems
}

export function sitemapProblems(xml: string): string[] {
  const problems: string[] = []
  if (!xml.includes('<urlset')) problems.push('no <urlset> in sitemap')
  if (!xml.includes('/proprietati')) problems.push('sitemap lacks /proprietati')
  for (const forbidden of SMOKE_SITEMAP_FORBIDDEN) {
    if (xml.includes(`${forbidden}<`) || xml.includes(`${forbidden}/`)) {
      problems.push(`sitemap must not list ${forbidden}`)
    }
  }
  return problems
}

export function robotsProblems(text: string): string[] {
  const problems: string[] = []
  if (!/sitemap:/i.test(text)) problems.push('robots.txt lacks a Sitemap: line')
  if (!/disallow:\s*\/api\//i.test(text)) problems.push('robots.txt does not disallow /api/')
  return problems
}

async function runCheck(
  id: string,
  path: string,
  run: () => Promise<string | null>,
): Promise<SmokeCheckResult> {
  try {
    const problem = await run()
    return problem === null
      ? { id, path, ok: true, detail: 'ok' }
      : { id, path, ok: false, detail: problem }
  } catch (error) {
    return {
      id,
      path,
      ok: false,
      detail: `request failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    }
  }
}

export async function runLiveSmoke(baseUrlRaw: string, fetchFn: SmokeFetch): Promise<SmokeReport> {
  const baseUrl = normalizeBaseUrl(baseUrlRaw)
  if (!baseUrl) {
    return {
      baseUrl: baseUrlRaw,
      ok: false,
      passed: 0,
      failed: 1,
      results: [{
        id: 'base-url',
        path: baseUrlRaw,
        ok: false,
        detail: 'base URL must be a valid http(s) origin, e.g. https://hqsimobiliare.ro',
      }],
    }
  }

  const results: SmokeCheckResult[] = []

  for (const route of SMOKE_PUBLIC_ROUTES) {
    results.push(await runCheck(`route:${route}`, route, async () => {
      const response = await fetchFn(`${baseUrl}${route}`)
      if (response.status !== 200) return `HTTP ${response.status}, expected 200`
      const body = await response.text()
      return body.includes('HQS') ? null : 'HTTP 200 but no HQS branding in body (wrong build?)'
    }))
  }

  for (const route of SMOKE_NOINDEX_ROUTES) {
    results.push(await runCheck(`noindex:${route}`, route, async () => {
      const response = await fetchFn(`${baseUrl}${route}`)
      if (response.status !== 200) return `HTTP ${response.status}, expected 200`
      const body = await response.text()
      return body.includes('noindex') ? null : 'no noindex marker found (draft/login must stay noindex)'
    }))
  }

  results.push(await runCheck('health', '/api/health', async () => {
    const response = await fetchFn(`${baseUrl}/api/health`)
    let body: unknown = null
    try {
      body = JSON.parse(await response.text())
    } catch {
      return `HTTP ${response.status} with non-JSON body`
    }
    const problems = healthProblems(body)
    if (response.status !== 200) problems.unshift(`HTTP ${response.status}, expected 200`)
    return problems.length > 0 ? problems.join('; ') : null
  }))

  results.push(await runCheck('opengraph-image', '/opengraph-image', async () => {
    const response = await fetchFn(`${baseUrl}/opengraph-image`)
    if (response.status !== 200) return `HTTP ${response.status}, expected 200`
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('image/png')) return `content-type is ${contentType || '(none)'}, expected image/png`
    const bytes = new Uint8Array(await response.arrayBuffer())
    return isPng(bytes) ? null : `body is not a PNG (${bytes.length} bytes)`
  }))

  results.push(await runCheck('sitemap', '/sitemap.xml', async () => {
    const response = await fetchFn(`${baseUrl}/sitemap.xml`)
    if (response.status !== 200) return `HTTP ${response.status}, expected 200`
    const problems = sitemapProblems(await response.text())
    return problems.length > 0 ? problems.join('; ') : null
  }))

  results.push(await runCheck('robots', '/robots.txt', async () => {
    const response = await fetchFn(`${baseUrl}/robots.txt`)
    if (response.status !== 200) return `HTTP ${response.status}, expected 200`
    const problems = robotsProblems(await response.text())
    return problems.length > 0 ? problems.join('; ') : null
  }))

  results.push(await runCheck('admin-anonymous', '/api/admin/dashboard', async () => {
    const response = await fetchFn(`${baseUrl}/api/admin/dashboard`)
    return response.status === 401
      ? null
      : `anonymous HTTP ${response.status}, expected 401`
  }))

  results.push(await runCheck('legacy-redirect', '/?page=calculator', async () => {
    const response = await fetchFn(`${baseUrl}/?page=calculator`, { redirect: 'manual' })
    const location = response.headers.get('location') ?? ''
    if (response.status >= 300 && response.status < 400) {
      return location.includes('/calculator-ipotecar')
        ? null
        : `redirects to ${location || '(no location)'}, expected /calculator-ipotecar`
    }
    // Some hosts serve the redirect client-side with 200; that is a
    // real observation to report, not a pass to assume.
    return `HTTP ${response.status}, expected a 3xx redirect to /calculator-ipotecar`
  }))

  const passed = results.filter((result) => result.ok).length
  return {
    baseUrl,
    ok: passed === results.length,
    passed,
    failed: results.length - passed,
    results,
  }
}
