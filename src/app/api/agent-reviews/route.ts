import { NextRequest, NextResponse } from 'next/server'
import {
  isAgentReviewsMissingError,
  normalizeEligibility,
  reviewerDisplayName,
  validateReviewDraft,
  type ReviewEligibilityRow,
} from '@/lib/agent-reviews'
import { quotaExceededMessage, quotaOptions } from '@/lib/account-quotas'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { requireAuthenticatedAccount, type AuthenticatedAccount } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

/**
 * Verified agent reviews (Phase 13). Authenticated, own viewing only.
 *
 * GET ?appointmentId= — eligibility from the agent_review_eligibility
 * RPC (completed viewing + recorded, opted-in agent + no prior review).
 * POST — create the review as PENDING via the caller's own client, so
 * RLS and the guard trigger re-validate everything server-side in the
 * database. The agent id is taken from the eligibility result, never
 * trusted from the request body. Until the migration is applied both
 * answer `migration_pending` instead of pretending reviews exist.
 */

/** Explicit row shape for the caller's own public.profiles row. */
interface OwnProfileNameRow {
  full_name: unknown
  name: unknown
}

/** Explicit row shape returned by the insert. */
interface CreatedReviewRow {
  id: string
  status: string
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function migrationPending() {
  return NextResponse.json(
    { status: 'migration_pending', eligible: false },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

async function loadEligibility(account: AuthenticatedAccount, appointmentId: string) {
  const { data, error } = await account.client.rpc('agent_review_eligibility', {
    p_appointment_id: appointmentId,
  })
  if (error) return { error }
  const rows = (Array.isArray(data) ? data : []) as ReviewEligibilityRow[]
  return { eligibility: normalizeEligibility(rows[0]) }
}

export async function GET(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if ('response' in account) return account.response

  const appointmentId = request.nextUrl.searchParams.get('appointmentId')?.trim() || ''
  if (!UUID_PATTERN.test(appointmentId)) {
    return NextResponse.json({ error: 'appointmentId invalid.' }, { status: 400 })
  }
  const { eligibility, error } = await loadEligibility(account, appointmentId)
  if (error) {
    if (isAgentReviewsMissingError(error)) return migrationPending()
    console.error('Agent review eligibility error:', error.message)
    return NextResponse.json({ error: 'Eligibilitatea nu a putut fi verificată.' }, { status: 500 })
  }
  return NextResponse.json(
    { status: 'ok', ...eligibility },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function POST(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if ('response' in account) return account.response

  // Phase 97: per-account quota (previously none).
  const limit = await checkGlobalRateLimit(request, quotaOptions('agent-review-create', account.userId))
  if (limit.limited) return rateLimitResponse(limit, quotaExceededMessage('agent-review-create'))

  let body: { appointmentId?: unknown; rating?: unknown; body?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  const appointmentId = typeof body.appointmentId === 'string' ? body.appointmentId.trim() : ''
  if (!UUID_PATTERN.test(appointmentId)) {
    return NextResponse.json({ error: 'appointmentId invalid.' }, { status: 400 })
  }
  const validated = validateReviewDraft({ rating: body.rating, body: body.body })
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 422 })
  }

  const { eligibility, error: eligibilityError } = await loadEligibility(account, appointmentId)
  if (eligibilityError) {
    if (isAgentReviewsMissingError(eligibilityError)) return migrationPending()
    console.error('Agent review eligibility error:', eligibilityError.message)
    return NextResponse.json({ error: 'Eligibilitatea nu a putut fi verificată.' }, { status: 500 })
  }
  if (!eligibility?.eligible || !eligibility.agentId) {
    return NextResponse.json(
      {
        error: 'Această vizionare nu poate fi recenzată.',
        reason: eligibility?.reason ?? null,
        existingStatus: eligibility?.existingStatus ?? null,
      },
      { status: 409 },
    )
  }

  // Display-name snapshot from the caller's own profile (first name +
  // last initial). Never derived from the email address.
  let displayName = reviewerDisplayName(null)
  const { data: profile } = await account.client
    .from('profiles')
    .select('full_name,name')
    .eq('id', account.userId)
    .maybeSingle()
  if (profile) {
    const row = profile as OwnProfileNameRow
    const fullName =
      (typeof row.full_name === 'string' && row.full_name.trim()) ||
      (typeof row.name === 'string' && row.name.trim()) ||
      null
    displayName = reviewerDisplayName(fullName)
  }

  const { data, error } = await account.client
    .from('agent_reviews')
    .insert({
      appointment_id: appointmentId,
      agent_id: eligibility.agentId,
      rating: validated.draft.rating,
      body: validated.draft.body,
      reviewer_display_name: displayName,
    })
    .select('id,status')
    .single()
  if (error) {
    if (isAgentReviewsMissingError(error)) return migrationPending()
    // Unique appointment_id: a concurrent submit already recorded it.
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Ai recenzat deja această vizionare.', reason: 'already_reviewed' },
        { status: 409 },
      )
    }
    console.error('Agent review create error:', error.message)
    return NextResponse.json({ error: 'Recenzia nu a putut fi salvată.' }, { status: 500 })
  }
  const created = data as CreatedReviewRow
  return NextResponse.json(
    { status: 'created', review: { id: created.id, status: created.status } },
    { status: 201, headers: { 'Cache-Control': 'no-store' } },
  )
}
