import { NextRequest, NextResponse } from 'next/server'

import { requireAgentApiKey } from '@/lib/agent-api-server'

export const dynamic = 'force-dynamic'

/**
 * Agent API v1 identity check (Phase 48). Any valid, unexpired,
 * unrevoked key may call this; it echoes the key's scopes/expiry so
 * integrators can verify a key without touching listing data.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAgentApiKey(request)
  if ('response' in auth) return auth.response

  return NextResponse.json(
    {
      agentId: auth.identity.agentId,
      scopes: auth.identity.scopes,
      keyExpiresAt: auth.identity.expiresAt,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
