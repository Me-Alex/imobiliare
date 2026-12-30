import { NextRequest, NextResponse } from 'next/server'

import { isAgentApiMissingError } from '@/lib/agent-api'
import { requireAgentApiKey } from '@/lib/agent-api-server'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

/** One viewing as returned by the agent_api_viewings RPC. */
export interface AgentApiViewingRow {
  id: string
  property_title: string | null
  start_at: string
  end_at: string
  status: string
  updated_at: string | null
}

/**
 * Agent API v1: the key owner's upcoming viewings (Phase 48), scope
 * `viewings:read`. Property title + times + status only — never
 * client name/email/phone or notes, mirroring the calendar feed.
 * Scope/revocation/expiry/ownership re-enforced inside the RPC.
 * Bounded: next 90 days, limit defaults to 50, hard cap 100.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAgentApiKey(request, 'viewings:read')
  if ('response' in auth) return auth.response

  const rawLimit = Number(request.nextUrl.searchParams.get('limit') ?? '50')
  const limit = Number.isFinite(rawLimit)
    ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
    : 50

  const { data, error } = await supabase.rpc('agent_api_viewings', {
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
    return NextResponse.json(
      { error: 'invalid_api_key' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  const viewings = data as AgentApiViewingRow[]
  return NextResponse.json(
    { viewings, count: viewings.length, limit },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
