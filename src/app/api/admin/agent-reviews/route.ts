import { NextRequest, NextResponse } from 'next/server'
import {
  isAgentReviewsMissingError,
  moderationDecision,
  type AgentReviewStatus,
} from '@/lib/agent-reviews'
import { requireAdmin } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

/**
 * Agent review moderation (Phase 13). Admin only.
 *
 * GET ?status=PENDING|APPROVED|REJECTED — moderation queue from the
 * admin_agent_review_queue RPC (which re-checks is_admin_user in the
 * database and never returns reviewer email/phone). PATCH — approve or
 * reject via moderate_agent_review; pending/rejected reviews stay
 * publicly hidden, approval publishes on the opted-in agent's profile.
 * Until the migration is applied both answer `migration_pending`.
 */

/** Explicit row shape from admin_agent_review_queue(). */
interface ModerationQueueRow {
  id: string
  appointment_id: string
  rating: number
  body: string | null
  reviewer_display_name: string
  agent_name: string | null
  property_title: string | null
  status: AgentReviewStatus
  moderation_note: string | null
  created_at: string
  moderated_at: string | null
}

/** Explicit row shape from moderate_agent_review(). */
interface ModeratedReviewRow {
  id: string
  status: string
}

const STATUSES: readonly string[] = ['PENDING', 'APPROVED', 'REJECTED']

function migrationPending() {
  return NextResponse.json(
    { status: 'migration_pending', reviews: [] },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request)
  if ('response' in auth) return auth.response

  const requested = request.nextUrl.searchParams.get('status')?.trim().toUpperCase() || 'PENDING'
  const status = STATUSES.includes(requested) ? requested : 'PENDING'
  const { data, error } = await auth.client.rpc('admin_agent_review_queue', {
    p_status: status,
  })
  if (error) {
    if (isAgentReviewsMissingError(error)) return migrationPending()
    console.error('Agent review queue error:', error.message)
    return NextResponse.json({ error: 'Coada de moderare nu a putut fi încărcată.' }, { status: 500 })
  }
  const rows = (Array.isArray(data) ? data : []) as ModerationQueueRow[]
  return NextResponse.json(
    {
      status: 'ok',
      queueStatus: status,
      reviews: rows.map((row) => ({
        id: row.id,
        appointmentId: row.appointment_id,
        rating: row.rating,
        body: row.body,
        reviewerDisplayName: row.reviewer_display_name,
        agentName: row.agent_name,
        propertyTitle: row.property_title,
        status: row.status,
        moderationNote: row.moderation_note,
        createdAt: row.created_at,
        moderatedAt: row.moderated_at,
      })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdmin(request)
  if ('response' in auth) return auth.response

  let body: { id?: unknown; decision?: unknown; note?: unknown; currentStatus?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  const id = typeof body.id === 'string' ? body.id.trim() : ''
  const note =
    typeof body.note === 'string' ? body.note.trim().slice(0, 500) || null : null
  const current: AgentReviewStatus = STATUSES.includes(String(body.currentStatus))
    ? (body.currentStatus as AgentReviewStatus)
    : 'PENDING'
  const decision = moderationDecision(current, body.decision)
  if (!id || !decision.ok) {
    return NextResponse.json(
      { error: decision.ok ? 'id lipsă.' : decision.error },
      { status: 422 },
    )
  }

  const { data, error } = await auth.client.rpc('moderate_agent_review', {
    p_review_id: id,
    p_decision: body.decision,
    p_note: note,
  })
  if (error) {
    if (isAgentReviewsMissingError(error)) return migrationPending()
    console.error('Agent review moderation error:', error.message)
    return NextResponse.json({ error: error.message }, { status: 409 })
  }
  const rows = (Array.isArray(data) ? data : []) as ModeratedReviewRow[]
  return NextResponse.json(
    { status: 'ok', review: rows[0] ? { id: rows[0].id, status: rows[0].status } : null },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
