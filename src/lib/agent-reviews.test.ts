import { describe, expect, it } from 'vitest'
import {
  isAgentReviewsMissingError,
  moderationDecision,
  normalizeEligibility,
  normalizePublicReviews,
  reviewEligibility,
  reviewerDisplayName,
  reviewSummaryLabel,
  summarizeReviews,
  validateReviewDraft,
  type EligibilityInput,
} from './agent-reviews'

const eligibleInput: EligibilityInput = {
  appointmentStatus: 'COMPLETED',
  checkedInAt: '2026-12-20T10:00:00Z',
  completedAt: '2026-12-20T11:00:00Z',
  clientId: 'client-1',
  reviewerId: 'client-1',
  appointmentAgentId: 'agent-1',
  completedBy: 'agent-1',
  agent: { role: 'AGENT', isActive: true, publicProfile: true },
  alreadyReviewed: false,
}

describe('review eligibility', () => {
  it('allows the client of a completed viewing with an opted-in agent', () => {
    expect(reviewEligibility(eligibleInput)).toMatchObject({ eligible: true, agentId: 'agent-1' })
  })

  it('falls back to completed_by when agent_id was never recorded', () => {
    expect(
      reviewEligibility({ ...eligibleInput, appointmentAgentId: null, completedBy: 'agent-2' }),
    ).toMatchObject({ eligible: true, agentId: 'agent-2' })
  })

  it('rejects non-completed viewings and missing attendance evidence', () => {
    for (const patch of [
      { appointmentStatus: 'CONFIRMED' },
      { appointmentStatus: 'NO_SHOW' },
      { checkedInAt: null },
      { completedAt: null },
    ]) {
      expect(reviewEligibility({ ...eligibleInput, ...patch }).reason).toBe('viewing_not_completed')
    }
  })

  it('rejects other clients, unattributed viewings and self-reviews', () => {
    expect(reviewEligibility({ ...eligibleInput, reviewerId: 'other' }).reason).toBe('not_your_viewing')
    expect(
      reviewEligibility({ ...eligibleInput, appointmentAgentId: null, completedBy: null }).reason,
    ).toBe('agent_not_recorded')
    expect(
      reviewEligibility({ ...eligibleInput, appointmentAgentId: 'client-1', completedBy: 'client-1' })
        .reason,
    ).toBe('self_review')
  })

  it('requires the public-profile opt-in, active staff role', () => {
    for (const agent of [
      { role: 'AGENT', isActive: true, publicProfile: false },
      { role: 'AGENT', isActive: false, publicProfile: true },
      { role: 'CLIENT', isActive: true, publicProfile: true },
    ]) {
      expect(reviewEligibility({ ...eligibleInput, agent }).reason).toBe('agent_not_opted_in')
    }
    expect(
      reviewEligibility({
        ...eligibleInput,
        agent: { role: 'ADMIN', isActive: true, publicProfile: true },
      }).eligible,
    ).toBe(true)
  })

  it('allows only one review per viewing', () => {
    expect(reviewEligibility({ ...eligibleInput, alreadyReviewed: true }).reason).toBe(
      'already_reviewed',
    )
  })

  it('normalizes eligibility RPC rows defensively', () => {
    expect(
      normalizeEligibility({
        eligible: true,
        reason: null,
        agent_id: 'agent-1',
        agent_name: ' Ana ',
        existing_status: null,
      }),
    ).toEqual({
      eligible: true,
      reason: null,
      agentId: 'agent-1',
      agentName: 'Ana',
      existingStatus: null,
    })
    expect(normalizeEligibility(null).eligible).toBe(false)
    expect(
      normalizeEligibility({ eligible: true, reason: 'already_reviewed', existing_status: 'PENDING' }),
    ).toMatchObject({ eligible: false, existingStatus: 'PENDING' })
  })
})

describe('review draft validation', () => {
  it('accepts an integer rating and optional trimmed body', () => {
    expect(validateReviewDraft({ rating: 5, body: '  Foarte bine. ' })).toEqual({
      ok: true,
      draft: { rating: 5, body: 'Foarte bine.' },
    })
    expect(validateReviewDraft({ rating: '4', body: '' })).toEqual({
      ok: true,
      draft: { rating: 4, body: null },
    })
  })

  it('rejects out-of-range, fractional and oversized input', () => {
    for (const rating of [0, 6, 3.5, 'x', null]) {
      expect(validateReviewDraft({ rating, body: null }).ok).toBe(false)
    }
    expect(validateReviewDraft({ rating: 5, body: 'a'.repeat(1001) }).ok).toBe(false)
    expect(validateReviewDraft({ rating: 5, body: 42 }).ok).toBe(false)
  })
})

describe('reviewer display name', () => {
  it('keeps first name and last initial only', () => {
    expect(reviewerDisplayName('Maria Popescu')).toBe('Maria P.')
    expect(reviewerDisplayName('Maria')).toBe('Maria')
    expect(reviewerDisplayName('')).toBe('Client verificat')
    expect(reviewerDisplayName(null)).toBe('Client verificat')
  })
})

describe('public reviews and summary', () => {
  it('drops contact fields and invalid rows', () => {
    const reviews = normalizePublicReviews([
      {
        id: 'r1',
        rating: 5,
        body: 'Bine',
        reviewer_display_name: 'Maria P.',
        created_at: '2026-12-21T10:00:00Z',
        reviewer_email: 'maria@example.com',
        reviewer_phone: '0700000000',
      },
      { id: 'r2', rating: 9, created_at: '2026-12-21T10:00:00Z' },
      { id: 'r1', rating: 1, created_at: '2026-12-22T10:00:00Z' },
    ])
    expect(reviews).toEqual([
      {
        id: 'r1',
        rating: 5,
        body: 'Bine',
        reviewerDisplayName: 'Maria P.',
        createdAt: '2026-12-21T10:00:00Z',
      },
    ])
    expect(JSON.stringify(reviews)).not.toContain('@')
  })

  it('states n always and hides the average below n=3', () => {
    expect(summarizeReviews([])).toEqual({ count: 0, average: null })
    expect(summarizeReviews([{ rating: 5 }, { rating: 5 }])).toEqual({ count: 2, average: null })
    expect(summarizeReviews([{ rating: 5 }, { rating: 4 }, { rating: 4 }])).toEqual({
      count: 3,
      average: 4.3,
    })
    // A supplied average below the floor is still suppressed.
    expect(summarizeReviews({ review_count: 2, average_rating: 5 })).toEqual({
      count: 2,
      average: null,
    })
    expect(summarizeReviews({ review_count: '4', average_rating: '4.25' })).toEqual({
      count: 4,
      average: 4.3,
    })
  })

  it('labels insufficient data honestly', () => {
    expect(reviewSummaryLabel({ count: 0, average: null })).toContain('n=0')
    expect(reviewSummaryLabel({ count: 2, average: null })).toContain('insuficiente')
    expect(reviewSummaryLabel({ count: 2, average: null })).toContain('n=2')
    expect(reviewSummaryLabel({ count: 3, average: 4.3 })).toContain('n=3')
  })
})

describe('moderation', () => {
  it('approves and rejects pending reviews, including takedown', () => {
    expect(moderationDecision('PENDING', 'APPROVE')).toEqual({ ok: true, next: 'APPROVED' })
    expect(moderationDecision('PENDING', 'REJECT')).toEqual({ ok: true, next: 'REJECTED' })
    expect(moderationDecision('APPROVED', 'REJECT')).toEqual({ ok: true, next: 'REJECTED' })
  })

  it('rejects no-ops and unknown decisions', () => {
    expect(moderationDecision('APPROVED', 'APPROVE').ok).toBe(false)
    expect(moderationDecision('PENDING', 'DELETE').ok).toBe(false)
  })
})

describe('migration grace', () => {
  it('recognizes missing table/RPC errors only', () => {
    expect(isAgentReviewsMissingError({ code: 'PGRST202', message: 'x' })).toBe(true)
    expect(isAgentReviewsMissingError({ code: '42P01', message: 'relation agent_reviews' })).toBe(true)
    expect(isAgentReviewsMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isAgentReviewsMissingError(null)).toBe(false)
  })
})
