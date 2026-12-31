import { describe, expect, it } from 'vitest'
import {
  parseDismissedReviewPrompts,
  reviewIneligibilityCopy,
  reviewPromptCandidates,
  reviewPromptHeadline,
  reviewPromptState,
  serializeDismissedReviewPrompts,
  type ReviewPromptViewing,
} from './review-collection'

const viewing = (patch: Partial<ReviewPromptViewing>): ReviewPromptViewing => ({
  id: 'v1', status: 'completed', clientId: 'client-1', propertyTitle: 'Apartament', date: '2026-12-20',
  ...patch,
})

describe('review prompt candidates (Phase 86)', () => {
  it('prompts only own completed viewings, newest first, deduped', () => {
    const candidates = reviewPromptCandidates([
      viewing({ id: 'old', date: '2026-12-01' }),
      viewing({ id: 'new', date: '2026-12-25' }),
      viewing({ id: 'new', date: '2026-12-25' }),
      viewing({ id: 'pending', status: 'pending' }),
      viewing({ id: 'confirmed', status: 'confirmed' }),
      viewing({ id: 'noshow', status: 'no_show' }),
      viewing({ id: 'cancelled', status: 'cancelled_by_client' }),
      viewing({ id: 'other', clientId: 'client-2' }),
      viewing({ id: 'anon', clientId: null }),
    ], 'client-1', false)
    expect(candidates.map((c) => c.appointmentId)).toEqual(['new', 'old'])
  })

  it('never prompts staff agenda or signed-out state', () => {
    expect(reviewPromptCandidates([viewing({})], 'client-1', true)).toEqual([])
    expect(reviewPromptCandidates([viewing({})], '', false)).toEqual([])
  })

  it('states: none / prompt with dismissed count / all dismissed', () => {
    const candidates = reviewPromptCandidates(
      [viewing({ id: 'a' }), viewing({ id: 'b', date: '2026-12-21' })], 'client-1', false)
    expect(reviewPromptState([], new Set())).toEqual({ kind: 'none', candidates: [] })
    expect(reviewPromptState(candidates, new Set(['a']))).toMatchObject({
      kind: 'prompt', dismissedCount: 1,
    })
    expect(reviewPromptState(candidates, new Set(['a', 'b'])).kind).toBe('dismissed')
  })

  it('dismissal storage round-trips and tolerates garbage', () => {
    const ids = new Set(['a', 'b'])
    expect(parseDismissedReviewPrompts(serializeDismissedReviewPrompts(ids))).toEqual(ids)
    expect(parseDismissedReviewPrompts(null)).toEqual(new Set())
    expect(parseDismissedReviewPrompts('not json')).toEqual(new Set())
    expect(parseDismissedReviewPrompts('{"a":1}')).toEqual(new Set())
    expect(parseDismissedReviewPrompts('[1,"x",""]')).toEqual(new Set(['x']))
  })

  it('no-prompt copy is honest per reason and silent for foreign viewings', () => {
    expect(reviewIneligibilityCopy('agent_not_opted_in')).toContain('profil public')
    expect(reviewIneligibilityCopy('agent_not_recorded')).toContain('nu este înregistrat un agent')
    expect(reviewIneligibilityCopy('viewing_not_completed')).toContain('după finalizarea')
    expect(reviewIneligibilityCopy('already_reviewed')).toContain('deja o recenzie')
    expect(reviewIneligibilityCopy('not_your_viewing')).toBeNull()
    expect(reviewIneligibilityCopy(null)).toBeNull()
    expect(reviewIneligibilityCopy('unknown_reason')).toBeNull()
  })

  it('headline counts candidates, never reviews received', () => {
    expect(reviewPromptHeadline(1)).toContain('o vizionare finalizată')
    expect(reviewPromptHeadline(3)).toContain('3 vizionări finalizate')
  })
})
