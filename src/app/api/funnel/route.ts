import { NextRequest, NextResponse } from 'next/server'
import { parseFunnelEvent } from '@/lib/funnel-analytics'
import { recordFunnelEvent } from '@/lib/funnel-store'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 256

/**
 * Funnel event intake (Phase 87). Public but rate-limited; accepts
 * exactly `{ event: <allowlisted> }`. Any extra key — ids, contact
 * data, query text — rejects the payload (400), so PII cannot be
 * stored even by a buggy or hostile client. Consent is checked on
 * the client before sending; the server stores only an aggregate
 * (day, event) counter. Response echoes nothing from the payload.
 */
export async function POST(request: NextRequest) {
  const limit = await checkGlobalRateLimit(request, {
    route: 'funnel', windowMs: 60_000, max: 60, onStoreFailure: 'memory',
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
  const event = parseFunnelEvent(body)
  if (!event) {
    return NextResponse.json({ error: 'Invalid funnel event' }, { status: 400 })
  }
  const stored = await recordFunnelEvent(event)
  return NextResponse.json(
    { ok: true, stored },
    { status: 202, headers: { 'Cache-Control': 'no-store' } },
  )
}
