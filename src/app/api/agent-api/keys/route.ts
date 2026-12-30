import { NextRequest, NextResponse } from 'next/server'

import {
  AGENT_API_NOT_ACTIVATED,
  API_KEY_HONESTY,
  MAX_ACTIVE_API_KEYS,
  apiKeyDisplayPrefix,
  apiKeyExpiryFromDays,
  apiKeyInfoFromRow,
  generateApiKey,
  hashApiKey,
  isAgentApiMissingError,
  validateApiKeyCreate,
  type ApiKeyRow,
} from '@/lib/agent-api'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { hasResponse, requireAccountRole } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

const KEY_SELECT = 'id,name,key_prefix,scopes,expires_at,revoked_at,last_used_at,created_at'
const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * Agent API key management (Phase 48), session-authenticated
 * AGENT/ADMIN only. The raw key is generated server-side, returned
 * exactly once in the POST response, and only its SHA-256 hash is
 * stored (the hash column is not selectable by the authenticated
 * role at all). Lists return prefix/scopes/state, never key material.
 * Pre-migration (20261230090000 not applied) both verbs answer an
 * honest 503 and nothing is stored anywhere as a substitute.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAccountRole(request, ['AGENT', 'ADMIN'])
  if (hasResponse(auth)) return auth.response

  const { data, error } = await auth.client
    .from('agent_api_keys')
    .select(KEY_SELECT)
    .eq('agent_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) {
    if (isAgentApiMissingError(error)) {
      return NextResponse.json({ error: AGENT_API_NOT_ACTIVATED }, { status: 503, headers: NO_STORE })
    }
    return NextResponse.json({ error: 'Cheile API nu au putut fi încărcate.' }, { status: 500, headers: NO_STORE })
  }
  const keys = ((data ?? []) as ApiKeyRow[]).map((row) => apiKeyInfoFromRow(row))
  return NextResponse.json({ keys }, { headers: NO_STORE })
}

export async function POST(request: NextRequest) {
  const auth = await requireAccountRole(request, ['AGENT', 'ADMIN'])
  if (hasResponse(auth)) return auth.response

  const limit = await checkGlobalRateLimit(request, {
    route: 'agent-api-key-create', windowMs: 3600_000, max: 20, onStoreFailure: 'memory',
    identity: auth.userId,
  })
  if (limit.limited) return rateLimitResponse(limit)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers: NO_STORE })
  }
  const validation = validateApiKeyCreate(body)
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.errors[0], errors: validation.errors },
      { status: 400, headers: NO_STORE },
    )
  }

  const { data: existing, error: existingError } = await auth.client
    .from('agent_api_keys')
    .select(KEY_SELECT)
    .eq('agent_id', auth.userId)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .limit(MAX_ACTIVE_API_KEYS)
  if (existingError) {
    if (isAgentApiMissingError(existingError)) {
      return NextResponse.json({ error: AGENT_API_NOT_ACTIVATED }, { status: 503, headers: NO_STORE })
    }
    return NextResponse.json({ error: 'Cheia API nu a putut fi creată.' }, { status: 500, headers: NO_STORE })
  }
  if ((existing ?? []).length >= MAX_ACTIVE_API_KEYS) {
    return NextResponse.json(
      { error: `Ai deja ${MAX_ACTIVE_API_KEYS} chei active. Revocă una înainte de a crea alta.` },
      { status: 409, headers: NO_STORE },
    )
  }

  const rawKey = generateApiKey()
  const { data, error } = await auth.client
    .from('agent_api_keys')
    .insert({
      agent_id: auth.userId,
      name: validation.value.name,
      key_hash: await hashApiKey(rawKey),
      key_prefix: apiKeyDisplayPrefix(rawKey),
      scopes: validation.value.scopes,
      expires_at: apiKeyExpiryFromDays(validation.value.expiryDays),
    })
    .select(KEY_SELECT)
    .single()
  if (error || !data) {
    if (error && isAgentApiMissingError(error)) {
      return NextResponse.json({ error: AGENT_API_NOT_ACTIVATED }, { status: 503, headers: NO_STORE })
    }
    return NextResponse.json({ error: 'Cheia API nu a putut fi creată.' }, { status: 500, headers: NO_STORE })
  }

  return NextResponse.json(
    {
      key: apiKeyInfoFromRow(data as ApiKeyRow),
      // Shown once, never stored in this form, never returned again.
      apiKey: rawKey,
      warning: API_KEY_HONESTY,
    },
    { status: 201, headers: NO_STORE },
  )
}
