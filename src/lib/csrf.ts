import { NextResponse } from 'next/server'

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

const TRUSTED_HOST_SUFFIXES = [
  'hqsimobiliare.ro',
  '.hqsimobiliare.ro',
  '.workers.dev',
  'localhost',
  '127.0.0.1',
]

function isTrustedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase()
  return TRUSTED_HOST_SUFFIXES.some((suffix) =>
    suffix.startsWith('.') ? lower.endsWith(suffix) : lower === suffix,
  )
}

/**
 * Validates the browser `Origin` header on state-changing requests to prevent
 * Cross-Site Request Forgery (CSRF). Requests without an `Origin` header (such
 * as server-to-server calls or unit test harnesses) are permitted.
 */
export function verifySameOrigin(request: Request): NextResponse | null {
  if (!STATE_CHANGING_METHODS.has(request.method.toUpperCase())) {
    return null
  }

  const originHeader = request.headers.get('origin')
  if (!originHeader) {
    return null
  }

  let originHost: string
  try {
    originHost = new URL(originHeader).hostname.toLowerCase()
  } catch {
    return NextResponse.json(
      { error: 'Originea cererii este invalidă.' },
      { status: 403 },
    )
  }

  const targetHostHeader =
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    new URL(request.url).hostname
  const targetHost = targetHostHeader.split(':')[0]?.trim().toLowerCase() || ''

  if (originHost === targetHost || isTrustedHostname(originHost)) {
    return null
  }

  return NextResponse.json(
    { error: 'Cerere respinsă: origine neautorizată (protecție CSRF).' },
    { status: 403 },
  )
}
