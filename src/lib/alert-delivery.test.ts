import { describe, expect, it } from 'vitest'
import {
  alertMatchesAtPrice,
  alertNotificationCopy,
  classifyAlertEvent,
  emailDeliveryState,
  planAlertMatches,
  secretMatches,
  type AlertCriteria,
  type AlertListing,
  type AlertPriceEvent,
} from './alert-delivery'

const alert: AlertCriteria = {
  id: 'alert-1',
  email: 'client@example.com',
  zone: 'Dorobanți',
  propertyType: 'APARTMENT',
  minPrice: null,
  maxPrice: 150_000,
  minRooms: 2,
  active: true,
  createdAt: '2026-12-01T00:00:00.000Z',
}

const listing: AlertListing = {
  id: 'prop-1',
  slug: 'apartament-dorobanti',
  title: 'Apartament 2 camere',
  zone: 'Dorobanti',
  type: 'APARTMENT',
  rooms: 2,
  status: 'PUBLISHED',
}

function event(partial: Partial<AlertPriceEvent>): AlertPriceEvent {
  return {
    id: 'hist-1',
    propertyId: 'prop-1',
    oldPrice: 160_000,
    newPrice: 145_000,
    currency: 'EUR',
    oldCurrency: null,
    changedAt: '2026-12-20T10:00:00.000Z',
    source: 'update',
    ...partial,
  }
}

describe('alertMatchesAtPrice', () => {
  it('matches zone without diacritics and respects bounds', () => {
    expect(alertMatchesAtPrice(alert, listing, 150_000)).toBe(true)
    expect(alertMatchesAtPrice(alert, listing, 150_001)).toBe(false)
    expect(alertMatchesAtPrice({ ...alert, minRooms: 3 }, listing, 100_000)).toBe(false)
    expect(alertMatchesAtPrice({ ...alert, zone: 'Militari' }, listing, 100_000)).toBe(false)
  })
})

describe('classifyAlertEvent', () => {
  it('new_match when a drop crosses into the criteria', () => {
    const match = classifyAlertEvent(alert, listing, event({}))
    expect(match?.kind).toBe('new_match')
    expect(match?.dedupeKey).toBe('alert-1:hist-1')
    expect(match?.changePercent).toBeCloseTo(-9.375)
  })

  it('price_drop when already matching and price falls further', () => {
    const match = classifyAlertEvent(
      alert,
      listing,
      event({ oldPrice: 140_000, newPrice: 130_000 }),
    )
    expect(match?.kind).toBe('price_drop')
  })

  it('new_listing for an initial row after alert creation', () => {
    const match = classifyAlertEvent(
      alert,
      listing,
      event({ source: 'initial', oldPrice: null, newPrice: 120_000 }),
    )
    expect(match?.kind).toBe('new_listing')
    expect(match?.changePercent).toBeNull()
  })

  it('refuses retroactive, demo, unpublished and inactive cases', () => {
    expect(
      classifyAlertEvent(alert, listing, event({ changedAt: '2026-11-01T00:00:00.000Z' })),
    ).toBeNull()
    expect(classifyAlertEvent(alert, { ...listing, isDemo: true }, event({}))).toBeNull()
    expect(classifyAlertEvent(alert, { ...listing, status: 'DRAFT' }, event({}))).toBeNull()
    expect(classifyAlertEvent({ ...alert, active: false }, listing, event({}))).toBeNull()
  })

  it('refuses currency mismatch and currency switches', () => {
    expect(classifyAlertEvent(alert, listing, event({ currency: 'RON' }))).toBeNull()
    expect(
      classifyAlertEvent(alert, listing, event({ oldCurrency: 'RON', oldPrice: 700_000 })),
    ).toBeNull()
  })

  it('ignores increases while already matching and non-matching prices', () => {
    expect(
      classifyAlertEvent(alert, listing, event({ oldPrice: 130_000, newPrice: 140_000 })),
    ).toBeNull()
    expect(
      classifyAlertEvent(alert, listing, event({ oldPrice: 200_000, newPrice: 180_000 })),
    ).toBeNull()
  })

  it('already-met target does not notify without a recorded change', () => {
    // No event at all is the creation-time state: nothing to classify.
    // An initial row dated before the alert (backfill) is also refused.
    expect(
      classifyAlertEvent(
        alert,
        listing,
        event({
          source: 'initial',
          oldPrice: null,
          newPrice: 100_000,
          changedAt: '2026-10-01T00:00:00.000Z',
        }),
      ),
    ).toBeNull()
  })
})

describe('planAlertMatches', () => {
  const listings = new Map([[listing.id, listing]])

  it('drops already-notified dedupe keys', () => {
    const plan = planAlertMatches({
      alerts: [alert],
      listingsById: listings,
      events: [event({})],
      existingDedupeKeys: new Set(['alert-1:hist-1']),
    })
    expect(plan.matches).toHaveLength(0)
    expect(plan.alreadyNotified).toBe(1)
  })

  it('caps per user and defers the rest without marking them', () => {
    const events = Array.from({ length: 8 }, (_, i) =>
      event({
        id: `hist-${i}`,
        oldPrice: 140_000,
        newPrice: 130_000 - i * 1000,
        changedAt: `2026-12-${String(20 - i).padStart(2, '0')}T10:00:00.000Z`,
      }),
    )
    const plan = planAlertMatches({
      alerts: [alert],
      listingsById: listings,
      events,
      existingDedupeKeys: new Set(),
      maxPerUser: 5,
    })
    expect(plan.matches).toHaveLength(5)
    expect(plan.deferredByCap).toBe(3)
    // Newest first.
    expect(plan.matches[0]?.event.id).toBe('hist-0')
  })

  it('caps globally across recipients', () => {
    const other: AlertCriteria = { ...alert, id: 'alert-2', email: 'alt@example.com' }
    const plan = planAlertMatches({
      alerts: [alert, other],
      listingsById: listings,
      events: [event({})],
      existingDedupeKeys: new Set(),
      maxTotal: 1,
    })
    expect(plan.matches).toHaveLength(1)
    expect(plan.deferredByCap).toBe(1)
  })
})

describe('emailDeliveryState', () => {
  it('requires both key and sender, never leaks values', () => {
    expect(emailDeliveryState({})).toEqual({ configured: false, reason: 'missing_api_key' })
    expect(emailDeliveryState({ RESEND_API_KEY: 'x' })).toEqual({
      configured: false,
      reason: 'missing_from_address',
    })
    expect(
      emailDeliveryState({ RESEND_API_KEY: 'x', NOTIFICATION_FROM_EMAIL: 'a@b.ro' }),
    ).toEqual({ configured: true, provider: 'resend' })
  })
})

describe('secretMatches', () => {
  it('fails closed and compares content', () => {
    expect(secretMatches('abc', undefined)).toBe(false)
    expect(secretMatches(null, 'abc')).toBe(false)
    expect(secretMatches('abc', 'abc')).toBe(true)
    expect(secretMatches('abd', 'abc')).toBe(false)
    expect(secretMatches('abcd', 'abc')).toBe(false)
  })
})

describe('alertNotificationCopy', () => {
  it('states old → new price with percent for drops', () => {
    const match = classifyAlertEvent(
      alert,
      listing,
      event({ oldPrice: 140_000, newPrice: 126_000 }),
    )
    expect(match).not.toBeNull()
    const copy = alertNotificationCopy(match!)
    expect(copy.title).toContain('Preț redus')
    expect(copy.message).toContain('140.000 €')
    expect(copy.message).toContain('126.000 €')
    expect(copy.message).toContain('10,0%')
  })

  it('english copy keeps the romanian listing title and labels it (Phase 38)', () => {
    const match = classifyAlertEvent(
      alert,
      listing,
      event({ oldPrice: 140_000, newPrice: 126_000 }),
    )
    const copy = alertNotificationCopy(match!, 'en')
    expect(copy.title).toContain('Price reduced')
    expect(copy.message).toContain('Apartament 2 camere')
    expect(copy.message).toContain('140,000 €')
    expect(copy.message).toContain('126,000 €')
    expect(copy.message).toContain('10.0%')
    expect(copy.message).toContain('not machine-translated')
  })

  it('english new-listing copy; romanian stays the default', () => {
    const match = classifyAlertEvent(
      alert,
      listing,
      event({ oldPrice: null, newPrice: 145_000, source: 'initial' }),
    )
    expect(alertNotificationCopy(match!, 'en').title).toContain('New property')
    expect(alertNotificationCopy(match!).title).toContain('Proprietate nouă')
    expect(alertNotificationCopy(match!).message).not.toContain(
      'not machine-translated',
    )
  })
})
