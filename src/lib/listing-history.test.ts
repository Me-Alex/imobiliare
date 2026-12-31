import { describe, expect, it } from 'vitest'
import {
  buildListingHistory,
  isPublishedAtMissingError,
  LISTING_HISTORY_GAP_LABELS,
} from './listing-history'
import { PRICE_HISTORY_DETAIL_LIMIT, type PriceHistoryEntry } from './price-history'

const entry = (patch: Partial<PriceHistoryEntry>): PriceHistoryEntry => ({
  oldPrice: 100000,
  newPrice: 95000,
  currency: 'EUR',
  changedAt: '2026-12-10T10:00:00Z',
  source: 'update',
  ...patch,
})

const base = {
  createdAt: '2026-11-01T10:00:00Z',
  publishedAt: '2026-11-02T10:00:00Z',
  updatedAt: '2026-11-02T10:00:00Z',
  priceHistory: [
    entry({}),
    entry({
      oldPrice: null,
      newPrice: 100000,
      changedAt: '2026-11-01T10:00:00Z',
      source: 'initial',
    }),
  ],
  trustVerificationStatus: 'VERIFIED',
  verifiedAt: '2026-11-05T10:00:00Z',
}

describe('buildListingHistory', () => {
  it('assembles recorded events newest first with price percent', () => {
    const history = buildListingHistory(base)
    expect(history.isDemo).toBe(false)
    expect(history.events.map((event) => event.kind)).toEqual([
      'price_change',
      'verified',
      'published',
      'price_initial',
      'created',
    ])
    expect(history.events[0]?.percent).toBe(-5)
    expect(history.priceChangeCount).toBe(1)
    expect(history.recordingSince).toBe('2026-11-01T10:00:00Z')
    expect(history.gaps).toEqual(['price_before_recording_unknown', 'unrecorded_changes'])
  })

  it('demo listings claim no events', () => {
    const history = buildListingHistory({ ...base, isDemo: true })
    expect(history.events).toEqual([])
    expect(history.gaps).toEqual(['demo'])
    expect(history.priceChangeCount).toBe(0)
  })

  it('never relabels creation as publication', () => {
    const history = buildListingHistory({ ...base, publishedAt: null })
    expect(history.events.some((event) => event.kind === 'published')).toBe(false)
    expect(history.events.some((event) => event.kind === 'created')).toBe(true)
    expect(history.gaps).toContain('publication_date_unknown')
  })

  it('does not double-count creation equal to publication', () => {
    const history = buildListingHistory({
      ...base,
      publishedAt: base.createdAt,
    })
    expect(history.events.filter((event) => event.kind === 'created')).toEqual([])
    expect(history.events.filter((event) => event.kind === 'published')).toHaveLength(1)
  })

  it('distinguishes unavailable price history from an empty read', () => {
    expect(buildListingHistory({ ...base, priceHistory: undefined }).gaps).toContain(
      'price_history_unavailable',
    )
    expect(buildListingHistory({ ...base, priceHistory: [] }).gaps).toContain(
      'price_history_empty',
    )
  })

  it('states the bound when the baseline fell outside the read', () => {
    const many = Array.from({ length: PRICE_HISTORY_DETAIL_LIMIT }, (_, index) =>
      entry({ changedAt: `2026-12-${String((index % 28) + 1).padStart(2, '0')}T10:00:00Z` }),
    )
    const history = buildListingHistory({ ...base, priceHistory: many })
    expect(history.recordingSince).toBeNull()
    expect(history.gaps).toContain('price_history_bounded')
  })

  it('states unknown recording start when baseline is missing below the bound', () => {
    const history = buildListingHistory({ ...base, priceHistory: [entry({})] })
    expect(history.gaps).toContain('price_recording_start_unknown')
  })

  it('only shows verification for VERIFIED status with a valid date', () => {
    const stray = buildListingHistory({ ...base, trustVerificationStatus: 'PENDING' })
    expect(stray.events.some((event) => event.kind === 'verified')).toBe(false)
    expect(stray.gaps).toContain('no_verification_recorded')

    const dateless = buildListingHistory({ ...base, verifiedAt: 'not-a-date' })
    expect(dateless.events.some((event) => event.kind === 'verified')).toBe(false)
    expect(dateless.gaps).toContain('no_verification_recorded')
  })

  it('shows a distinct last update with unknown cause, suppresses explained ones', () => {
    const distinct = buildListingHistory({
      ...base,
      updatedAt: '2026-12-20T10:00:00Z',
    })
    expect(distinct.events[0]?.kind).toBe('last_update')

    const sameAsPriceChange = buildListingHistory({
      ...base,
      updatedAt: '2026-12-10T10:00:00Z',
    })
    expect(sameAsPriceChange.events.some((event) => event.kind === 'last_update')).toBe(false)

    const atCreation = buildListingHistory({ ...base, updatedAt: base.createdAt })
    expect(atCreation.events.some((event) => event.kind === 'last_update')).toBe(false)
  })

  it('invalid created date is a stated gap, not an event', () => {
    const history = buildListingHistory({ ...base, createdAt: 'garbage', publishedAt: null })
    expect(history.events.some((event) => event.kind === 'created')).toBe(false)
    expect(history.gaps).toContain('created_date_unknown')
  })

  it('percent is null across a currency switch', () => {
    const history = buildListingHistory({
      ...base,
      priceHistory: [entry({ oldCurrency: 'RON', currency: 'EUR' })],
    })
    expect(history.events.find((event) => event.kind === 'price_change')?.percent).toBeNull()
  })

  it('every gap has Romanian copy', () => {
    for (const label of Object.values(LISTING_HISTORY_GAP_LABELS)) {
      expect(label.length).toBeGreaterThan(20)
    }
  })
})

describe('isPublishedAtMissingError', () => {
  it('matches missing-column errors for published_at only', () => {
    expect(
      isPublishedAtMissingError({
        code: '42703',
        message: 'column properties.published_at does not exist',
      }),
    ).toBe(true)
    expect(
      isPublishedAtMissingError({
        code: 'PGRST204',
        message: "Could not find the 'published_at' column of 'properties' in the schema cache",
      }),
    ).toBe(true)
    expect(
      isPublishedAtMissingError({ code: '42703', message: 'column properties.other does not exist' }),
    ).toBe(false)
    expect(isPublishedAtMissingError({ code: '42501', message: 'published_at permission denied' })).toBe(
      false,
    )
    expect(isPublishedAtMissingError(null)).toBe(false)
  })
})
