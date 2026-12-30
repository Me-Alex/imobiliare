import { describe, expect, it } from 'vitest'
import {
  aggregateFeedbackByListing,
  aggregateListingFeedback,
  FEEDBACK_AGGREGATE_FLOOR,
  isStructuredFeedbackMissingError,
  structuredFeedbackFromRow,
  validateStructuredFeedback,
  type ViewingFeedbackRow,
} from './viewing-feedback'

const completed = (row: ViewingFeedbackRow): ViewingFeedbackRow => ({
  status: 'COMPLETED',
  ...row,
})

describe('validateStructuredFeedback', () => {
  it('normalizes dimensions and dedupes tags', () => {
    expect(
      validateStructuredFeedback({
        dimensions: { condition: 4, light: null },
        tags: ['luminos', 'luminos', 'pret-mare'],
      }),
    ).toEqual({ dimensions: { condition: 4 }, tags: ['luminos', 'pret-mare'] })
  })

  it('refuses unknown tags, invalid ratings and too many tags', () => {
    expect(() => validateStructuredFeedback({ tags: ['superb'] })).toThrow('nu este validă')
    expect(() => validateStructuredFeedback({ dimensions: { light: 6 } })).toThrow('între 1 și 5')
    expect(() => validateStructuredFeedback({ dimensions: { layout: 2.5 } })).toThrow('între 1 și 5')
    expect(() =>
      validateStructuredFeedback({
        tags: ['luminos', 'linistit', 'spatios', 'pret-corect', 'zona-buna', 'zgomotos', 'inghesuit'],
      }),
    ).toThrow('cel mult 6')
  })
})

describe('aggregateListingFeedback', () => {
  it('counts only completed viewings with feedback', () => {
    const aggregate = aggregateListingFeedback([
      completed({ rating: 5, would_proceed: true }),
      { status: 'CONFIRMED', rating: 1, feedback: 'Nu a avut loc.', would_proceed: false },
      { status: 'NO_SHOW', rating: 1 },
      completed({}),
      completed({ feedback: '  ', would_proceed: null }),
    ])
    expect(aggregate.responses).toBe(1)
    expect(aggregate.averageRating).toBe(5)
    expect(aggregate.comments).toEqual([])
  })

  it('hides dimension and tag aggregates below the floor but keeps n=', () => {
    const aggregate = aggregateListingFeedback([
      completed({ feedback_condition_rating: 5, feedback_tags: ['luminos'], feedback: 'Bun.' }),
      completed({ feedback_condition_rating: 1, feedback_tags: ['luminos'] }),
    ])
    expect(aggregate.responses).toBe(2)
    expect(aggregate.sufficient).toBe(false)
    expect(aggregate.dimensions.find((d) => d.key === 'condition')).toMatchObject({
      n: 2,
      average: null,
    })
    expect(aggregate.tags).toEqual([])
    // Verbatim handling is unchanged: exact text, no identity fields.
    expect(aggregate.comments).toEqual([{ text: 'Bun.', at: null, rating: null }])
    expect(Object.keys(aggregate.comments[0] ?? {})).not.toContain('client_name')
  })

  it('aggregates dimensions and tags at the floor, per-dimension n respected', () => {
    const rows = [
      completed({
        rating: 5, would_proceed: true, feedback_condition_rating: 4,
        feedback_light_rating: 5, feedback_tags: ['luminos', 'pret-mare'],
        feedback: 'Luminos.', start_at: '2026-12-20T10:00:00Z',
      }),
      completed({
        rating: 3, would_proceed: false, feedback_condition_rating: 2,
        feedback_tags: ['luminos'], start_at: '2026-12-22T10:00:00Z',
      }),
      completed({
        would_proceed: false, feedback_condition_rating: 3,
        feedback_tags: ['zgomotos', 'necunoscut'], feedback: 'Zgomot.',
        start_at: '2026-12-21T10:00:00Z',
      }),
    ]
    const aggregate = aggregateListingFeedback(rows, 'prop-1')
    expect(aggregate.sufficient).toBe(true)
    expect(aggregate.responses).toBe(FEEDBACK_AGGREGATE_FLOOR)
    expect(aggregate.dimensions.find((d) => d.key === 'condition')).toMatchObject({
      n: 3,
      average: 3,
    })
    // Only one light rating: its own n is below the floor, stays hidden.
    expect(aggregate.dimensions.find((d) => d.key === 'light')).toMatchObject({
      n: 1,
      average: null,
    })
    expect(aggregate.tags[0]).toMatchObject({ key: 'luminos', count: 2 })
    expect(aggregate.tags[0]?.share).toBeCloseTo(2 / 3)
    // Unknown stored tags never surface.
    expect(aggregate.tags.map((tag) => tag.key)).not.toContain('necunoscut')
    expect(aggregate.comments.map((comment) => comment.text)).toEqual(['Zgomot.', 'Luminos.'])
    expect(aggregate.wouldProceed).toBe(1)
    expect(aggregate.wouldNotProceed).toBe(2)
  })

  it('reports an honest empty aggregate', () => {
    const aggregate = aggregateListingFeedback([])
    expect(aggregate).toMatchObject({
      responses: 0, ratedCount: 0, averageRating: null, sufficient: false, tags: [], comments: [],
    })
  })
})

describe('aggregateFeedbackByListing', () => {
  it('groups per listing and omits excluded (demo) listings', () => {
    const rows = [
      completed({ property_id: 'a', rating: 4 }),
      completed({ property_id: 'a', rating: 2 }),
      completed({ property_id: 'demo', rating: 5 }),
      completed({ rating: 5 }),
    ]
    const aggregates = aggregateFeedbackByListing(rows, new Set(['demo']))
    expect(aggregates).toHaveLength(1)
    expect(aggregates[0]).toMatchObject({ propertyId: 'a', responses: 2, averageRating: 3 })
  })
})

describe('structuredFeedbackFromRow / missing-column detection', () => {
  it('ignores invalid stored values', () => {
    expect(
      structuredFeedbackFromRow({
        feedback_condition_rating: 9,
        feedback_light_rating: 4,
        feedback_tags: ['luminos', 'inventat', 'luminos'],
      }),
    ).toEqual({ dimensions: { light: 4 }, tags: ['luminos'] })
  })

  it('detects only Phase 53 missing-column errors', () => {
    expect(isStructuredFeedbackMissingError({
      code: 'PGRST204',
      message: "Could not find the 'feedback_tags' column of 'appointments'",
    })).toBe(true)
    expect(isStructuredFeedbackMissingError({
      code: '42703',
      message: 'column appointments.feedback_light_rating does not exist',
    })).toBe(true)
    expect(isStructuredFeedbackMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isStructuredFeedbackMissingError({ code: '42703', message: 'column other does not exist' })).toBe(false)
    expect(isStructuredFeedbackMissingError(null)).toBe(false)
  })
})
