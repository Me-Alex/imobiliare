/**
 * Verified agent reviews (Phase 13) — pure logic.
 *
 * A review exists only when ALL of these hold (enforced again by the
 * migration trigger + RLS, which are the authority):
 * - the viewing (public.appointments) is COMPLETED/DONE with recorded
 *   check-in and completion — booking acceptance is not evidence;
 * - the reviewer is that viewing's client (one review per viewing);
 * - the reviewed agent is the viewing's recorded agent
 *   (appointments.agent_id, falling back to completed_by — the staff
 *   member the attendance trigger recorded as completing the viewing;
 *   staff_reference is only a client preference and never attributes);
 * - that agent opted in to a public profile (Phase 10 public_profile)
 *   and is an active AGENT/ADMIN. No opt-in, no review surface.
 *
 * Moderation: reviews start PENDING and are hidden publicly until an
 * admin approves them. The average is shown only at n >= 3; below that
 * the count is stated and the average is explicitly insufficient.
 * No review or rating is ever invented, seeded or backfilled from the
 * private viewing feedback (appointments.rating/feedback stay private).
 */

export type AgentReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export const MIN_REVIEWS_FOR_AVERAGE = 3
export const REVIEW_BODY_MAX = 1000
export const PUBLIC_REVIEW_LIST_LIMIT = 50

export interface PublicAgentReview {
  id: string
  rating: number
  body: string | null
  /** First name + last initial snapshot; never email or phone. */
  reviewerDisplayName: string
  createdAt: string
}

/** Explicit row shape from public_agent_reviews(); no inferred types. */
export interface PublicAgentReviewRow {
  id: unknown
  rating: unknown
  body?: unknown
  reviewer_display_name?: unknown
  created_at?: unknown
  // Deliberately never read, dropped if a future RPC ever carried them:
  reviewer_email?: unknown
  reviewer_phone?: unknown
  email?: unknown
  phone?: unknown
}

/** Explicit row shape from public_agent_review_summary(). */
export interface AgentReviewSummaryRow {
  review_count: unknown
  average_rating?: unknown
}

export interface AgentReviewSummary {
  /** Approved reviews behind the summary (always stated). */
  count: number
  /** Null below MIN_REVIEWS_FOR_AVERAGE — insufficient, said as such. */
  average: number | null
}

/** Explicit row shape from agent_review_eligibility(). */
export interface ReviewEligibilityRow {
  eligible: unknown
  reason: unknown
  agent_id?: unknown
  agent_name?: unknown
  existing_status?: unknown
}

export type ReviewIneligibilityReason =
  | 'not_your_viewing'
  | 'viewing_not_completed'
  | 'agent_not_recorded'
  | 'agent_not_opted_in'
  | 'self_review'
  | 'already_reviewed'

export interface ReviewEligibility {
  eligible: boolean
  reason: ReviewIneligibilityReason | null
  agentId: string | null
  agentName: string | null
  existingStatus: AgentReviewStatus | null
}

const REASONS: readonly string[] = [
  'not_your_viewing',
  'viewing_not_completed',
  'agent_not_recorded',
  'agent_not_opted_in',
  'self_review',
  'already_reviewed',
]

function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

export function normalizeEligibility(row: ReviewEligibilityRow | null | undefined): ReviewEligibility {
  if (!row || typeof row !== 'object') {
    return { eligible: false, reason: null, agentId: null, agentName: null, existingStatus: null }
  }
  const reason =
    typeof row.reason === 'string' && REASONS.includes(row.reason)
      ? (row.reason as ReviewIneligibilityReason)
      : null
  const existing =
    row.existing_status === 'PENDING' ||
    row.existing_status === 'APPROVED' ||
    row.existing_status === 'REJECTED'
      ? row.existing_status
      : null
  return {
    eligible: row.eligible === true && reason === null,
    reason,
    agentId: textOrNull(row.agent_id),
    agentName: textOrNull(row.agent_name),
    existingStatus: existing,
  }
}

/** Pure mirror of the DB eligibility rules, for tests and UI copy. */
export interface EligibilityInput {
  appointmentStatus: string
  checkedInAt: string | null
  completedAt: string | null
  clientId: string | null
  reviewerId: string
  appointmentAgentId: string | null
  completedBy: string | null
  agent: { role: string; isActive: boolean; publicProfile: boolean } | null
  alreadyReviewed: boolean
}

export function reviewEligibility(input: EligibilityInput): ReviewEligibility {
  const agentId = input.appointmentAgentId || input.completedBy || null
  const base = { agentId, agentName: null, existingStatus: null }
  if (!input.clientId || input.clientId !== input.reviewerId) {
    return { ...base, eligible: false, reason: 'not_your_viewing' }
  }
  const status = input.appointmentStatus.toUpperCase()
  if (
    (status !== 'COMPLETED' && status !== 'DONE') ||
    !input.checkedInAt ||
    !input.completedAt
  ) {
    return { ...base, eligible: false, reason: 'viewing_not_completed' }
  }
  if (!agentId || !input.agent) {
    return { ...base, eligible: false, reason: 'agent_not_recorded' }
  }
  if (agentId === input.reviewerId) {
    return { ...base, eligible: false, reason: 'self_review' }
  }
  if (
    !input.agent.publicProfile ||
    !input.agent.isActive ||
    (input.agent.role !== 'AGENT' && input.agent.role !== 'ADMIN')
  ) {
    return { ...base, eligible: false, reason: 'agent_not_opted_in' }
  }
  if (input.alreadyReviewed) {
    return { ...base, eligible: false, reason: 'already_reviewed' }
  }
  return { ...base, eligible: true, reason: null }
}

export interface ReviewDraft {
  rating: number
  body: string | null
}

export function validateReviewDraft(input: {
  rating: unknown
  body: unknown
}): { ok: true; draft: ReviewDraft } | { ok: false; error: string } {
  const rating = typeof input.rating === 'string' ? Number(input.rating) : input.rating
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, error: 'Alege o evaluare între 1 și 5.' }
  }
  if (input.body != null && typeof input.body !== 'string') {
    return { ok: false, error: 'Comentariul trebuie să fie text.' }
  }
  const body = typeof input.body === 'string' ? input.body.trim() : ''
  if (body.length > REVIEW_BODY_MAX) {
    return { ok: false, error: `Comentariul poate avea cel mult ${REVIEW_BODY_MAX} de caractere.` }
  }
  return { ok: true, draft: { rating, body: body || null } }
}

/**
 * Public display name snapshot: first name + last initial only.
 * Falls back to a generic verified-client label; never derives a name
 * from an email address.
 */
export function reviewerDisplayName(fullName: string | null | undefined): string {
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean)
  const first = parts[0]
  if (!first) return 'Client verificat'
  if (parts.length === 1) return first
  const initial = (parts[parts.length - 1] || '').slice(0, 1).toUpperCase()
  return initial ? `${first} ${initial}.` : first
}

export function normalizePublicReview(row: PublicAgentReviewRow): PublicAgentReview | null {
  const id = textOrNull(row.id)
  const rating = typeof row.rating === 'string' ? Number(row.rating) : row.rating
  const createdAt = textOrNull(row.created_at)
  if (!id || !createdAt) return null
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return null
  }
  return {
    id,
    rating,
    body: textOrNull(row.body),
    reviewerDisplayName: textOrNull(row.reviewer_display_name) || 'Client verificat',
    createdAt,
  }
}

export function normalizePublicReviews(rows: unknown): PublicAgentReview[] {
  if (!Array.isArray(rows)) return []
  const reviews: PublicAgentReview[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const review = normalizePublicReview(row as PublicAgentReviewRow)
    if (!review || seen.has(review.id)) continue
    seen.add(review.id)
    reviews.push(review)
  }
  return reviews.slice(0, PUBLIC_REVIEW_LIST_LIMIT)
}

/**
 * Summary from approved reviews only. The count is always stated; the
 * average exists only at n >= MIN_REVIEWS_FOR_AVERAGE, even if a caller
 * (or a future RPC) supplies one below the floor.
 */
export function summarizeReviews(
  input: readonly { rating: number }[] | AgentReviewSummaryRow,
): AgentReviewSummary {
  if (Array.isArray(input as unknown)) {
    const list = input as readonly { rating: number }[]
    const ratings = list
      .map((review) => review.rating)
      .filter((rating) => Number.isInteger(rating) && rating >= 1 && rating <= 5)
    const count = ratings.length
    return {
      count,
      average:
        count >= MIN_REVIEWS_FOR_AVERAGE
          ? Math.round((ratings.reduce((sum, rating) => sum + rating, 0) / count) * 10) / 10
          : null,
    }
  }
  const row = input as AgentReviewSummaryRow
  const rawCount = typeof row.review_count === 'string' ? Number(row.review_count) : row.review_count
  const count =
    typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount > 0
      ? Math.floor(rawCount)
      : 0
  const rawAverage =
    typeof row.average_rating === 'string' ? Number(row.average_rating) : row.average_rating
  const average =
    count >= MIN_REVIEWS_FOR_AVERAGE &&
    typeof rawAverage === 'number' &&
    Number.isFinite(rawAverage) &&
    rawAverage >= 1 &&
    rawAverage <= 5
      ? Math.round(rawAverage * 10) / 10
      : null
  return { count, average }
}

export function reviewSummaryLabel(summary: AgentReviewSummary): string {
  if (summary.count === 0) return 'Nicio recenzie aprobată încă (n=0).'
  if (summary.average === null) {
    return `Recenzii insuficiente pentru o medie (n=${summary.count}; media se afișează de la ${MIN_REVIEWS_FOR_AVERAGE} recenzii aprobate).`
  }
  return `Medie ${summary.average.toLocaleString('ro-RO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} din 5 (n=${summary.count} recenzii aprobate).`
}

/** Admin moderation: approve/reject from any state except a no-op. */
export function moderationDecision(
  current: AgentReviewStatus,
  decision: unknown,
): { ok: true; next: AgentReviewStatus } | { ok: false; error: string } {
  if (decision !== 'APPROVE' && decision !== 'REJECT') {
    return { ok: false, error: 'Decizia trebuie să fie APPROVE sau REJECT.' }
  }
  const next: AgentReviewStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED'
  if (next === current) {
    return { ok: false, error: 'Recenzia este deja în această stare.' }
  }
  return { ok: true, next }
}

export const REVIEW_STATUS_LABELS: Record<AgentReviewStatus, string> = {
  PENDING: 'În așteptarea moderării — nu este publică',
  APPROVED: 'Aprobată și publică pe profilul agentului',
  REJECTED: 'Respinsă la moderare — nu este publică',
}

/** Migration not applied yet vs a real failure (code grace). */
export function isAgentReviewsMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  const message = typeof record.message === 'string' ? record.message : ''
  return (
    record.code === 'PGRST202' ||
    record.code === 'PGRST205' ||
    record.code === '42883' ||
    record.code === '42P01' ||
    /agent_reviews|agent_review_eligibility|public_agent_review|moderate_agent_review|admin_agent_review/.test(
      message,
    )
  )
}
