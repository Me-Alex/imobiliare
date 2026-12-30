import { NextRequest, NextResponse } from 'next/server'

import { isAgentApiMissingError } from '@/lib/agent-api'
import { requireAgentApiKey } from '@/lib/agent-api-server'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

/** One listing as returned by the agent_api_properties RPC. */
export interface AgentApiPropertyRow {
  id: string
  slug: string
  title: string
  status: string
  transaction_type: string | null
  price: number | string | null
  currency: string | null
  zone: string | null
  city: string | null
  updated_at: string | null
}

/**
 * Agent API v1: the key owner's own assigned listings (Phase 48),
 * scope `listings:read`. Scope, revocation, expiry and ownership are
 * re-enforced inside the RPC (the hash is presented again), so this
 * handler cannot widen access even if its own check regressed.
 * Bounded: limit defaults to 50, hard cap 100 in the RPC. No client
 * contact data exists in this payload.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAgentApiKey(request, 'listings:read')
  if ('response' in auth) return auth.response

  const rawLimit = Number(request.nextUrl.searchParams.get('limit') ?? '50')
  const limit = Number.isFinite(rawLimit)
    ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
    : 50

  const { data, error } = await supabase.rpc('agent_api_properties', {
    p_key_hash: auth.keyHash,
    p_limit: limit,
  })
  if (error) {
    return NextResponse.json(
      { error: isAgentApiMissingError(error) ? 'agent_api_not_activated' : 'agent_api_unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  if (!Array.isArray(data)) {
    // RPC returns null when the key no longer authorises (revoked
    // between authenticate and read) — same answer as a bad key.
    return NextResponse.json(
      { error: 'invalid_api_key' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  const properties = data as AgentApiPropertyRow[]
  return NextResponse.json(
    { properties, count: properties.length, limit },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
