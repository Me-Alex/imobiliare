import { NextRequest, NextResponse } from 'next/server'

import {
  AGENT_API_NOT_ACTIVATED,
  MAX_WEBHOOKS,
  WEBHOOK_DISPATCH_HONESTY,
  generateWebhookSecret,
  isAgentApiMissingError,
  validateWebhookCreate,
  webhookInfoFromRow,
  type WebhookRow,
} from '@/lib/agent-api'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { hasResponse, requireAccountRole } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

const WEBHOOK_SELECT = 'id,name,url,events,is_active,created_at,updated_at'
const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * Agent webhook endpoints (Phase 48), session-authenticated
 * AGENT/ADMIN only. The signing secret is generated server-side and
 * returned exactly once; it is stored (signing requires it) but the
 * column is not selectable through the table API — only the own-only
 * delivery RPC hands it to the server. URLs pass the SSRF guard in
 * validateWebhookUrl at creation and again before every delivery.
 * Automatic event dispatch is not active yet (see
 * WEBHOOK_DISPATCH_HONESTY); the manual test ping is the real
 * delivery path today. Pre-migration: honest 503, nothing stored.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAccountRole(request, ['AGENT', 'ADMIN'])
  if (hasResponse(auth)) return auth.response

  const { data, error } = await auth.client
    .from('agent_webhooks')
    .select(WEBHOOK_SELECT)
    .eq('agent_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) {
    if (isAgentApiMissingError(error)) {
      return NextResponse.json({ error: AGENT_API_NOT_ACTIVATED }, { status: 503, headers: NO_STORE })
    }
    return NextResponse.json({ error: 'Webhook-urile nu au putut fi încărcate.' }, { status: 500, headers: NO_STORE })
  }
  const webhooks = ((data ?? []) as WebhookRow[]).map(webhookInfoFromRow)
  return NextResponse.json(
    { webhooks, dispatchNote: WEBHOOK_DISPATCH_HONESTY },
    { headers: NO_STORE },
  )
}

export async function POST(request: NextRequest) {
  const auth = await requireAccountRole(request, ['AGENT', 'ADMIN'])
  if (hasResponse(auth)) return auth.response

  const limit = await checkGlobalRateLimit(request, {
    route: 'agent-webhook-create', windowMs: 3600_000, max: 20, onStoreFailure: 'memory',
    identity: auth.userId,
  })
  if (limit.limited) return rateLimitResponse(limit)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers: NO_STORE })
  }
  const validation = validateWebhookCreate(body)
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.errors[0], errors: validation.errors },
      { status: 400, headers: NO_STORE },
    )
  }

  const { data: existing, error: existingError } = await auth.client
    .from('agent_webhooks')
    .select('id')
    .eq('agent_id', auth.userId)
    .limit(MAX_WEBHOOKS)
  if (existingError) {
    if (isAgentApiMissingError(existingError)) {
      return NextResponse.json({ error: AGENT_API_NOT_ACTIVATED }, { status: 503, headers: NO_STORE })
    }
    return NextResponse.json({ error: 'Webhook-ul nu a putut fi creat.' }, { status: 500, headers: NO_STORE })
  }
  if ((existing ?? []).length >= MAX_WEBHOOKS) {
    return NextResponse.json(
      { error: `Ai deja ${MAX_WEBHOOKS} webhook-uri. Șterge unul înainte de a crea altul.` },
      { status: 409, headers: NO_STORE },
    )
  }

  const signingSecret = generateWebhookSecret()
  const { data, error } = await auth.client
    .from('agent_webhooks')
    .insert({
      agent_id: auth.userId,
      name: validation.value.name,
      url: validation.value.url,
      events: validation.value.events,
      signing_secret: signingSecret,
    })
    .select(WEBHOOK_SELECT)
    .single()
  if (error || !data) {
    if (error && isAgentApiMissingError(error)) {
      return NextResponse.json({ error: AGENT_API_NOT_ACTIVATED }, { status: 503, headers: NO_STORE })
    }
    return NextResponse.json({ error: 'Webhook-ul nu a putut fi creat.' }, { status: 500, headers: NO_STORE })
  }

  return NextResponse.json(
    {
      webhook: webhookInfoFromRow(data as WebhookRow),
      // Shown once; lists never return it again.
      signingSecret,
      warning: 'Secretul de semnare este afișat o singură dată. Salvează-l acum; verifică semnătura X-HQS-Signature la fiecare livrare.',
      dispatchNote: WEBHOOK_DISPATCH_HONESTY,
    },
    { status: 201, headers: NO_STORE },
  )
}
