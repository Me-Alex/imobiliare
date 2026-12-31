/**
 * Post-viewing review collection (Phase 86) — pure logic.
 *
 * Phase 13 built verified reviews: only the client of a COMPLETED
 * viewing, only for the recorded + public-profile-opted-in agent, one
 * review per viewing, PENDING until moderation. The form lived buried
 * under each completed viewing card and silently rendered nothing when
 * the client was ineligible or the eligibility check failed, so the
 * collection path was undiscoverable and its absence unexplained.
 *
 * This module decides only the *prompt*: which of the signed-in
 * client's own completed viewings are candidates to ask about, and
 * what honest copy explains a no-prompt state. It never decides
 * eligibility (the server + DB trigger do) and never invents a
 * review, rating or count of reviews received.
 */
import type { ReviewIneligibilityReason } from './agent-reviews'

export interface ReviewPromptCandidate {
  appointmentId: string
  propertyTitle: string
  /** Viewing date (ISO date string as loaded); display only. */
  date: string
}

export interface ReviewPromptViewing {
  id: string
  status: string
  clientId?: string | null
  propertyTitle: string
  date: string
}

/**
 * Candidates are exactly the viewings the Phase 13 form may render
 * for: own, completed. Anything else (pending/confirmed/no-show/
 * cancelled, someone else's, staff agenda) is never prompted — a
 * prompt must not imply a review is possible before the viewing
 * happened.
 */
export function reviewPromptCandidates(
  viewings: readonly ReviewPromptViewing[],
  userId: string,
  canManage: boolean,
): ReviewPromptCandidate[] {
  if (canManage || !userId) return []
  const seen = new Set<string>()
  const candidates: ReviewPromptCandidate[] = []
  for (const viewing of viewings) {
    if (viewing.status !== 'completed') continue
    if (viewing.clientId !== userId) continue
    if (!viewing.id || seen.has(viewing.id)) continue
    seen.add(viewing.id)
    candidates.push({
      appointmentId: viewing.id,
      propertyTitle: viewing.propertyTitle,
      date: viewing.date,
    })
  }
  return candidates.sort((a, b) => b.date.localeCompare(a.date))
}

export type ReviewPromptState =
  | { kind: 'none'; candidates: [] }
  | { kind: 'prompt'; candidates: ReviewPromptCandidate[]; dismissedCount: number }
  | { kind: 'dismissed'; candidates: ReviewPromptCandidate[] }

/**
 * Dismissal is a local, per-viewing "not now" preference — it never
 * deletes or blocks the review itself, and the state stays honest:
 * dismissed candidates are counted and can be restored, not hidden
 * as if they never existed.
 */
export function reviewPromptState(
  candidates: readonly ReviewPromptCandidate[],
  dismissedIds: ReadonlySet<string>,
): ReviewPromptState {
  if (candidates.length === 0) return { kind: 'none', candidates: [] }
  const active = candidates.filter((c) => !dismissedIds.has(c.appointmentId))
  if (active.length === 0) return { kind: 'dismissed', candidates: [...candidates] }
  return {
    kind: 'prompt',
    candidates: active,
    dismissedCount: candidates.length - active.length,
  }
}

export const REVIEW_PROMPT_DISMISSED_KEY = 'pm-review-prompt-dismissed-v1'
const MAX_DISMISSED = 200

export function parseDismissedReviewPrompts(raw: string | null): Set<string> {
  if (!raw) return new Set()
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set()
    return new Set(
      parsed.filter((v): v is string => typeof v === 'string' && v.length > 0).slice(0, MAX_DISMISSED),
    )
  } catch {
    return new Set()
  }
}

export function serializeDismissedReviewPrompts(ids: ReadonlySet<string>): string {
  return JSON.stringify([...ids].slice(0, MAX_DISMISSED))
}

/**
 * Honest no-prompt copy per server eligibility reason. Shown instead
 * of the previous silent empty render, so a client who completed a
 * viewing understands why no review form is offered. `not_your_viewing`
 * stays silent (null): the form only renders for the owner, so that
 * reason means stale/foreign state and explaining it would leak
 * nothing useful.
 */
export function reviewIneligibilityCopy(
  reason: ReviewIneligibilityReason | string | null | undefined,
): string | null {
  switch (reason) {
    case 'viewing_not_completed':
      return 'Recenzia pentru agent devine posibilă după finalizarea vizionării, cu prezența confirmată.'
    case 'agent_not_recorded':
      return 'Pentru această vizionare nu este înregistrat un agent, așa că nu se poate lăsa o recenzie verificată.'
    case 'agent_not_opted_in':
      return 'Agentul acestei vizionări nu are profil public activat, așa că recenziile verificate nu sunt deschise pentru el.'
    case 'self_review':
      return 'Nu îți poți recenza propria vizionare.'
    case 'already_reviewed':
      return 'Ai lăsat deja o recenzie pentru această vizionare (o singură recenzie per vizionare).'
    default:
      return null
  }
}

export function reviewPromptHeadline(count: number): string {
  return count === 1
    ? 'Ai o vizionare finalizată — poți recenza agentul'
    : `Ai ${count} vizionări finalizate — poți recenza agenții`
}
