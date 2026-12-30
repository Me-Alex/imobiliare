import { NextRequest, NextResponse } from 'next/server'

import {
  AGENT_API_NOT_ACTIVATED,
  isAgentApiMissingError,
  type WebhookRow,
} from '@/lib/agent-api'
import { deliverWebhook } from '@/lib/agent-api-server'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { hasResponse, requireAccountRole } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Manual webhook test ping (Phase 48): one real signed POST to the
 * agent's own endpoint, attempted exactly once — no retries, no
 * queue. `delivered` is true only on a 2xx from the receiver;
 * redirects are reported, never followed. The attempt (status code
 * or error kind + duration, never the response body) is recorded in
 * agent_webhook_deliveries; if that insert fails the response says
 * `recorded: false` instead of implying a log exists. Rate-limited
 * per account so the ping cannot be used as a request cannon.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAccountRole(request, ['AGENT', 'ADMIN'])
  if (hasResponse(auth)) return auth.response

  const limit = await checkGlobalRateLimit(request, {
    route: 'agent-webhook-test', windowMs: 3600_000, max: 30, onStoreFailure: 'memory',
    identity: auth.userId,
  })
  if (limit.limited) return rateLimitResponse(limit)

  const { id } = await params
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'Webhook inexistent.' }, { status: 404, headers: NO_STORE })
  }

  const { data: webhook, error: webhookError } = await auth.client
    .from('agent_webhooks')
    .select('id,name,url,events,is_active,created_at,updated_at')
    .eq('id', id)
    .eq('agent_id', auth.userId)
    .maybeSingle()
  if (webhookError) {
    if (isAgentApiMissingError(webhookError)) {
      return NextResponse.json({ error: AGENT_API_NOT_ACTIVATED }, { status: 503, headers: NO_STORE })
    }
    return NextResponse.json({ error: 'Webhook-ul nu a putut fi încărcat.' }, { status: 500, headers: NO_STORE })
  }
  if (!webhook) {
    return NextResponse.json({ error: 'Webhook inexistent.' }, { status: 404, headers: NO_STORE })
  }
  const row = webhook as WebhookRow
  if (!row.is_active) {
    return NextResponse.json(
      { error: 'Webhook-ul este dezactivat; ping-ul nu a fost trimis.' },
      { status: 409, headers: NO_STORE },
    )
  }

  // The signing secret is not selectable via the table API; this
  // own-only RPC is the single path that hands it to the server.
  const { data: secret, error: secretError } = await auth.client.rpc(
    'agent_webhook_signing_secret',
    { p_webhook_id: id },
  )
  if (secretError || typeof secret !== 'string' || !secret) {
    if (secretError && isAgentApiMissingError(secretError)) {
      return NextResponse.json({ error: AGENT_API_NOT_ACTIVATED }, { status: 503, headers: NO_STORE })
    }
    return NextResponse.json(
      { error: 'Secretul de semnare nu a putut fi citit; ping-ul nu a fost trimis.' },
      { status: 500, headers: NO_STORE },
    )
  }

  const attempt = await deliverWebhook({
    url: row.url,
    secret,
    event: 'ping',
    data: { message: 'Ping de test HQS Imobiliare', webhookId: row.id },
  })

  const { error: recordError } = await auth.client
    .from('agent_webhook_deliveries')
    .insert({
      webhook_id: row.id,
      agent_id: auth.userId,
      event: 'ping',
      status_code: attempt.outcome.statusCode,
      error_kind: attempt.outcome.errorKind,
      duration_ms: attempt.durationMs,
    })

  return NextResponse.json(
    {
      delivered: attempt.outcome.delivered,
      statusCode: attempt.outcome.statusCode,
      errorKind: attempt.outcome.errorKind,
      durationMs: attempt.durationMs,
      deliveryId: attempt.deliveryId,
      recorded: !recordError,
      note: 'O singură încercare, fără reîncercări. Livrat înseamnă răspuns 2xx de la serverul tău.',
    },
    { headers: NO_STORE },
  )
}
