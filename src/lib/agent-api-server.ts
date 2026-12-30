import { NextRequest, NextResponse } from 'next/server'

import {
  agentApiIdentityFromRow,
  buildWebhookPayload,
  classifyDeliveryStatus,
  hashApiKey,
  isAgentApiMissingError,
  isApiKeyFormat,
  signWebhookPayload,
  validateWebhookUrl,
  WEBHOOK_DELIVERY_TIMEOUT_MS,
  type AgentApiIdentity,
  type AgentApiIdentityRow,
  type ApiScope,
  type WebhookDeliveryOutcome,
  type WebhookEvent,
} from '@/lib/agent-api'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { supabase } from '@/lib/supabase'

/**
 * Server side of the agent API (Phase 48).
 *
 * Authentication: `Authorization: Bearer hqs_live_…`. The raw key is
 * hashed here and only the hash reaches the `agent_api_authenticate`
 * RPC, which enforces revoked/expired/inactive-agent in the database.
 * Unknown, malformed, revoked and expired keys all answer the same
 * 401 (no oracle); a valid key without the route's scope answers 403.
 *
 * Rate limits, both D1-backed fixed windows (memory fallback only
 * when no D1 binding exists, per global-rate-limit policy):
 * - per client IP: 300/min across the v1 surface (abuse bound);
 * - per API key: 120/min (the documented quota).
 * The IP check runs before authentication so credential guessing is
 * bounded too; the per-key check runs after, keyed by key id.
 */

export const AGENT_API_IP_LIMIT = { windowMs: 60_000, max: 300 } as const
export const AGENT_API_KEY_LIMIT = { windowMs: 60_000, max: 120 } as const

export type AgentApiAuthResult =
  | { identity: AgentApiIdentity; keyHash: string }
  | { response: Response }

function jsonError(error: string, status: number, headers: Record<string, string> = {}) {
  return {
    response: NextResponse.json(
      { error },
      { status, headers: { 'Cache-Control': 'no-store', ...headers } },
    ),
  }
}

export async function requireAgentApiKey(
  request: NextRequest,
  requiredScope?: ApiScope,
): Promise<AgentApiAuthResult> {
  const ipLimit = await checkGlobalRateLimit(request, {
    route: 'agent-api-v1-ip',
    ...AGENT_API_IP_LIMIT,
    onStoreFailure: 'memory',
  })
  if (ipLimit.limited) {
    return { response: rateLimitResponse(ipLimit, 'Rate limit exceeded. Retry later.') }
  }

  const authorization = request.headers.get('Authorization')
  const key = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!key || !isApiKeyFormat(key)) {
    return jsonError('invalid_api_key', 401, { 'WWW-Authenticate': 'Bearer' })
  }

  const keyHash = await hashApiKey(key)
  const { data, error } = await supabase.rpc('agent_api_authenticate', {
    p_key_hash: keyHash,
  })
  if (error) {
    if (isAgentApiMissingError(error)) return jsonError('agent_api_not_activated', 503)
    return jsonError('agent_api_unavailable', 503)
  }
  const row = Array.isArray(data) ? (data[0] as AgentApiIdentityRow | undefined) : undefined
  if (!row) {
    return jsonError('invalid_api_key', 401, { 'WWW-Authenticate': 'Bearer' })
  }
  const identity = agentApiIdentityFromRow(row)

  const keyLimit = await checkGlobalRateLimit(request, {
    route: 'agent-api-v1-key',
    ...AGENT_API_KEY_LIMIT,
    onStoreFailure: 'memory',
    identity: identity.keyId,
  })
  if (keyLimit.limited) {
    return { response: rateLimitResponse(keyLimit, 'Rate limit exceeded for this API key. Retry later.') }
  }

  if (requiredScope && !identity.scopes.includes(requiredScope)) {
    return jsonError('insufficient_scope', 403)
  }
  return { identity, keyHash }
}

export interface WebhookDeliveryAttempt {
  outcome: WebhookDeliveryOutcome
  durationMs: number
  deliveryId: string
}

/**
 * One real signed POST to a webhook endpoint. Exactly one attempt —
 * no retries and no queue exist, and callers must not claim
 * otherwise. The URL is re-validated (SSRF) immediately before the
 * fetch, redirects are not followed, the response body is discarded
 * unread (only the status is recorded), and a hard timeout applies.
 */
export async function deliverWebhook(options: {
  url: string
  secret: string
  event: WebhookEvent
  data: Record<string, unknown>
  fetchImpl?: typeof fetch
  now?: Date
}): Promise<WebhookDeliveryAttempt> {
  const deliveryId = crypto.randomUUID()
  const started = Date.now()
  const urlCheck = validateWebhookUrl(options.url)
  if (!urlCheck.ok) {
    return {
      outcome: { delivered: false, statusCode: null, errorKind: 'blocked_url' },
      durationMs: 0,
      deliveryId,
    }
  }
  const now = options.now ?? new Date()
  const body = JSON.stringify(buildWebhookPayload(options.event, options.data, {
    id: deliveryId,
    now,
  }))
  const signature = await signWebhookPayload(
    options.secret,
    body,
    Math.floor(now.getTime() / 1000),
  )
  const fetchImpl = options.fetchImpl ?? fetch
  try {
    const response = await fetchImpl(urlCheck.url, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(WEBHOOK_DELIVERY_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'HQS-Imobiliare-Webhooks/1',
        'X-HQS-Event': options.event,
        'X-HQS-Delivery': deliveryId,
        'X-HQS-Signature': signature,
      },
      body,
    })
    return {
      outcome: classifyDeliveryStatus(response.status),
      durationMs: Date.now() - started,
      deliveryId,
    }
  } catch (error) {
    const timedOut = error instanceof Error
      && (error.name === 'TimeoutError' || error.name === 'AbortError')
    return {
      outcome: {
        delivered: false,
        statusCode: null,
        errorKind: timedOut ? 'timeout' : 'network',
      },
      durationMs: Date.now() - started,
      deliveryId,
    }
  }
}
