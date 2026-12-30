import { NextRequest, NextResponse } from 'next/server'

import { AGENT_API_NOT_ACTIVATED, isAgentApiMissingError } from '@/lib/agent-api'
import { hasResponse, requireAccountRole } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Revoke an API key (Phase 48). DELETE here means revoke, not erase:
 * the row stays (prefix/scopes/last-used remain auditable) with
 * revoked_at set, and the authenticate RPC rejects it from that
 * moment. Own keys only — RLS has no admin override, so nobody
 * revokes a colleague's key. Already-revoked/unknown ids answer 404.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAccountRole(request, ['AGENT', 'ADMIN'])
  if (hasResponse(auth)) return auth.response

  const { id } = await params
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'Cheie inexistentă.' }, { status: 404, headers: NO_STORE })
  }

  const { data, error } = await auth.client
    .from('agent_api_keys')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('agent_id', auth.userId)
    .is('revoked_at', null)
    .select('id,revoked_at')
  if (error) {
    if (isAgentApiMissingError(error)) {
      return NextResponse.json({ error: AGENT_API_NOT_ACTIVATED }, { status: 503, headers: NO_STORE })
    }
    return NextResponse.json({ error: 'Cheia nu a putut fi revocată.' }, { status: 500, headers: NO_STORE })
  }
  if (!data || data.length === 0) {
    return NextResponse.json({ error: 'Cheie inexistentă sau deja revocată.' }, { status: 404, headers: NO_STORE })
  }
  return NextResponse.json({ revoked: true, id }, { headers: NO_STORE })
}
