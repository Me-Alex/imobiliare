import { NextRequest, NextResponse } from 'next/server'

import { AGENT_API_NOT_ACTIVATED, isAgentApiMissingError } from '@/lib/agent-api'
import { hasResponse, requireAccountRole } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Delete a webhook endpoint (Phase 48), own endpoints only (RLS has
 * no admin override). Deleting also deletes its recorded delivery
 * attempts (FK cascade) and its signing secret with the row.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAccountRole(request, ['AGENT', 'ADMIN'])
  if (hasResponse(auth)) return auth.response

  const { id } = await params
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'Webhook inexistent.' }, { status: 404, headers: NO_STORE })
  }

  const { data, error } = await auth.client
    .from('agent_webhooks')
    .delete()
    .eq('id', id)
    .eq('agent_id', auth.userId)
    .select('id')
  if (error) {
    if (isAgentApiMissingError(error)) {
      return NextResponse.json({ error: AGENT_API_NOT_ACTIVATED }, { status: 503, headers: NO_STORE })
    }
    return NextResponse.json({ error: 'Webhook-ul nu a putut fi șters.' }, { status: 500, headers: NO_STORE })
  }
  if (!data || data.length === 0) {
    return NextResponse.json({ error: 'Webhook inexistent.' }, { status: 404, headers: NO_STORE })
  }
  return NextResponse.json({ deleted: true, id }, { headers: NO_STORE })
}
