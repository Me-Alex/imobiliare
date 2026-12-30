/**
 * Privacy-safe client error reporting (Phase 29).
 *
 * What is reported is an allow-list, not a scrubbed copy of the error:
 * the boundary kind, the error *class name* (allow-listed), the Next.js
 * digest (an opaque hash), and a route template with identifiers removed.
 * The error message, stack, URL query/hash, user agent, IP and any form
 * content are never sent by the client helper and never accepted/stored
 * by the server — extra fields in a payload are dropped, not persisted.
 * That is stronger than regex-scrubbing free text, which inevitably leaks
 * the one shape nobody anticipated (a name or address inside a message).
 */

export const CLIENT_ERROR_KINDS = ['render', 'global'] as const
export type ClientErrorKind = (typeof CLIENT_ERROR_KINDS)[number]

export interface ClientErrorReport {
  kind: ClientErrorKind
  /** Allow-listed error class name, e.g. TypeError; otherwise 'Error'. */
  errorName: string
  /** Route template, identifiers replaced with ':id'; no query/hash. */
  route: string
  /** Next.js error digest (opaque), or null when absent/invalid. */
  digest: string | null
}

const KNOWN_ERROR_NAMES = new Set([
  'Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError',
  'URIError', 'EvalError', 'AggregateError', 'DOMException', 'AbortError',
  'ChunkLoadError', 'NetworkError',
])

export function scrubErrorName(value: unknown): string {
  return typeof value === 'string' && KNOWN_ERROR_NAMES.has(value) ? value : 'Error'
}

const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SAFE_SEGMENT = /^[a-z0-9][a-z0-9-]*$/i

/**
 * '/proprietati/<uuid>?x=1' -> '/proprietati/:id'. Any segment that is not
 * a plain slug (uuid, number, email-shaped, long token, encoded data) is
 * replaced, so identifiers and personal data in paths cannot be stored.
 */
export function scrubRoute(value: unknown): string {
  if (typeof value !== 'string') return '/'
  const pathname = value.split(/[?#]/, 1)[0] ?? '/'
  const segments = pathname.split('/').filter(Boolean).slice(0, 8)
  if (segments.length === 0) return '/'
  const scrubbed = segments.map((segment) => {
    if (UUID_SEGMENT.test(segment)) return ':id'
    if (/^\d+$/.test(segment)) return ':id'
    if (segment.length > 64 || !SAFE_SEGMENT.test(segment)) return ':id'
    return segment.toLowerCase()
  })
  return `/${scrubbed.join('/')}`.slice(0, 200)
}

export function scrubDigest(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null
}

/** Validate + allow-list a payload. Returns null when kind is not known. */
export function parseClientErrorReport(body: unknown): ClientErrorReport | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const record = body as Record<string, unknown>
  if (!CLIENT_ERROR_KINDS.includes(record.kind as ClientErrorKind)) return null
  return {
    kind: record.kind as ClientErrorKind,
    errorName: scrubErrorName(record.errorName),
    route: scrubRoute(record.route),
    digest: scrubDigest(record.digest),
  }
}

/** Stable aggregate key: identical failures collapse into one counted row. */
export function clientErrorFingerprint(report: ClientErrorReport): string {
  return [report.kind, report.errorName, report.route, report.digest ?? '-'].join('|')
}

// ---------------------------------------------------------------------------
// Browser sender (used by the error boundaries)
// ---------------------------------------------------------------------------

const sentThisPageLoad = new Set<string>()
const MAX_PER_PAGE_LOAD = 5

/**
 * Fire-and-forget. Never sends message/stack. Deduplicated per page load
 * so a render loop cannot flood the endpoint (the server rate-limits too).
 */
export function reportClientError(input: {
  kind: ClientErrorKind
  errorName?: string
  digest?: string
}): void {
  try {
    if (typeof window === 'undefined' || sentThisPageLoad.size >= MAX_PER_PAGE_LOAD) return
    const report = parseClientErrorReport({
      kind: input.kind,
      errorName: input.errorName,
      route: window.location.pathname,
      digest: input.digest,
    })
    if (!report) return
    const fingerprint = clientErrorFingerprint(report)
    if (sentThisPageLoad.has(fingerprint)) return
    sentThisPageLoad.add(fingerprint)
    const payload = JSON.stringify(report)
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon('/api/client-errors', new Blob([payload], { type: 'application/json' }))
      return
    }
    void fetch('/api/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    // Reporting must never break the error page itself.
  }
}
