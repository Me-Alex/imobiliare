import { NextRequest, NextResponse } from 'next/server'
import { parseClientErrorReport } from '@/lib/client-error-report'
import { recordClientError } from '@/lib/client-error-store'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 2_048

/**
 * Client error reporting (Phase 29). Public but rate-limited; accepts an
 * allow-list only (kind, error class name, scrubbed route template,
 * digest). Message/stack/PII fields are dropped by the parser, never
 * stored. Response echoes nothing from the payload.
 */
export async function POST(request: NextRequest) {
  const limit = await checkGlobalRateLimit(request, {
    route: 'client-errors', windowMs: 60_000, max: 10, onStoreFailure: 'memory',
  })
  if (limit.limited) return rateLimitResponse(limit)

  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload too large' }, { status: 413 })
  }
  const text = await request.text().catch(() => '')
  if (text.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Payload too large' }, { status: 413 })
  }

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  const report = parseClientErrorReport(body)
  if (!report) {
    return NextResponse.json({ error: 'Invalid error report' }, { status: 400 })
  }

  const stored = await recordClientError(report)
  return NextResponse.json(
    { ok: true, stored },
    { status: 202, headers: { 'Cache-Control': 'no-store' } },
  )
}
