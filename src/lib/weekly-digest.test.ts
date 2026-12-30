import { describe, expect, it } from 'vitest'
import {
  computeWeeklyDigest,
  digestCategoryLabels,
  digestDedupeKey,
  digestEmailCopy,
  digestSendDecision,
  digestSummaryLine,
  digestWeekKey,
  type DigestNotificationRow,
} from './weekly-digest'

const NOW = new Date('2026-12-29T10:00:00.000Z')

function row(partial: Partial<DigestNotificationRow>): DigestNotificationRow {
  return {
    id: 'n1',
    kind: 'price_drop',
    title: 'Preț redus',
    message: 'Apartament: 100.000 € → 95.000 €.',
    propertySlug: 'apartament-floreasca-2-camere',
    readAt: null,
    createdAt: '2026-12-28T10:00:00.000Z',
    ...partial,
  }
}

describe('computeWeeklyDigest', () => {
  it('counts by category inside the labelled 7-day window only', () => {
    const digest = computeWeeklyDigest(
      [
        row({ id: 'a', kind: 'price_drop' }),
        row({ id: 'b', kind: 'new_listing', readAt: '2026-12-28T11:00:00.000Z' }),
        row({ id: 'c', kind: 'saved_search_price_drop' }),
        row({ id: 'd', kind: 'saved_search_new' }),
        row({ id: 'e', kind: 'deal_message', propertySlug: '' }),
        row({ id: 'f', kind: 'something_else' }),
        // Exactly at window start: included. One ms before: excluded.
        row({ id: 'g', createdAt: '2026-12-22T10:00:00.000Z' }),
        row({ id: 'h', createdAt: '2026-12-22T09:59:59.999Z' }),
        // Future-dated rows are not claimed as past activity.
        row({ id: 'i', createdAt: '2026-12-30T10:00:00.000Z' }),
      ],
      NOW,
    )
    expect(digest.windowStart).toBe('2026-12-22T10:00:00.000Z')
    expect(digest.windowEnd).toBe(NOW.toISOString())
    expect(digest.counts).toEqual({ priceAlerts: 3, savedSearches: 2, account: 1, other: 1 })
    expect(digest.total).toBe(7)
    expect(digest.unread).toBe(6)
    expect(digest.excluded.outsideWindow).toBe(2)
    expect(digest.rowsConsidered).toBe(9)
  })

  it('empty state is honest: zero counts, no invented items', () => {
    const digest = computeWeeklyDigest([], NOW)
    expect(digest.total).toBe(0)
    expect(digest.items).toEqual([])
    expect(digest.counts).toEqual({ priceAlerts: 0, savedSearches: 0, account: 0, other: 0 })
  })

  it('excludes digest rows themselves, demo listings and invalid dates, stating each', () => {
    const digest = computeWeeklyDigest(
      [
        row({ id: 'a', kind: 'weekly_digest', propertySlug: '' }),
        row({ id: 'b', propertySlug: 'studio-unirii' }),
        row({ id: 'c', createdAt: 'not-a-date' }),
        row({ id: 'd' }),
      ],
      NOW,
    )
    expect(digest.total).toBe(1)
    expect(digest.excluded).toEqual({
      outsideWindow: 0,
      digestRows: 1,
      demoListings: 1,
      invalidDate: 1,
    })
  })

  it('caps listed items but counts all rows, newest first', () => {
    const rows = Array.from({ length: 15 }, (_, index) =>
      row({
        id: `n${index}`,
        createdAt: new Date(NOW.getTime() - index * 3600000).toISOString(),
      }),
    )
    const digest = computeWeeklyDigest(rows, NOW, true)
    expect(digest.total).toBe(15)
    expect(digest.items).toHaveLength(10)
    expect(digest.items[0]?.id).toBe('n0')
    expect(digest.truncated).toBe(true)
  })
})

describe('digestWeekKey / dedupe', () => {
  it('same ISO week (Europe/Bucharest) dedupes, next week does not', () => {
    // 2026-12-29 is a Tuesday; 2027-01-01 Friday is the same ISO week.
    const tue = new Date('2026-12-29T10:00:00.000Z')
    const fri = new Date('2027-01-01T10:00:00.000Z')
    const nextMon = new Date('2027-01-04T10:00:00.000Z')
    expect(digestWeekKey(tue)).toBe(digestWeekKey(fri))
    expect(digestWeekKey(nextMon)).not.toBe(digestWeekKey(tue))
    expect(digestDedupeKey('User@Example.ro', tue)).toBe(
      digestDedupeKey('user@example.ro', fri),
    )
    expect(digestDedupeKey('user@example.ro', nextMon)).not.toBe(
      digestDedupeKey('user@example.ro', tue),
    )
  })

  it('Bucharest date, not UTC date, decides the week boundary', () => {
    // Sunday 23:30 UTC = Monday 01:30 in Bucharest (UTC+2 in winter):
    // already the next ISO week there.
    const sundayUtc = new Date('2027-01-03T23:30:00.000Z')
    const mondayUtc = new Date('2027-01-04T10:00:00.000Z')
    expect(digestWeekKey(sundayUtc)).toBe(digestWeekKey(mondayUtc))
  })
})

describe('digestSendDecision', () => {
  it('opted out and already-recorded block before anything else', () => {
    expect(
      digestSendDecision({ total: 3, optedOut: true, alreadyRecorded: false, emailConfigured: true }),
    ).toBe('opted_out')
    expect(
      digestSendDecision({ total: 3, optedOut: false, alreadyRecorded: true, emailConfigured: true }),
    ).toBe('already_recorded_this_week')
  })

  it('empty digest is never sent or recorded', () => {
    expect(
      digestSendDecision({ total: 0, optedOut: false, alreadyRecorded: false, emailConfigured: true }),
    ).toBe('empty')
  })

  it('unconfigured email records SKIPPED instead of claiming a send', () => {
    expect(
      digestSendDecision({ total: 2, optedOut: false, alreadyRecorded: false, emailConfigured: false }),
    ).toBe('record_skipped_not_configured')
    expect(
      digestSendDecision({ total: 2, optedOut: false, alreadyRecorded: false, emailConfigured: true }),
    ).toBe('send')
  })
})

describe('digestEmailCopy', () => {
  it('states window, counts basis and no automatic schedule', () => {
    const digest = computeWeeklyDigest([row({})], NOW)
    const { subject, body } = digestEmailCopy(digest, 'https://example.ro/')
    expect(subject).toContain('7 zile')
    expect(body).toContain('1 notificări în ultimele 7 zile')
    expect(body).toContain('https://example.ro/proprietati/apartament-floreasca-2-camere')
    expect(body).toContain('Nu există încă o trimitere automată săptămânală programată')
    expect(body).not.toContain('în fiecare săptămână vei primi')
  })

  it('english digest: labels, summary, /en links, content note (Phase 38)', () => {
    const digest = computeWeeklyDigest([row({})], NOW)
    expect(digestCategoryLabels('en').priceAlerts).toContain('Price alerts')
    expect(digestSummaryLine(digest, 'en')).toContain(
      '1 notifications in the last 7 days',
    )
    expect(digestSummaryLine(computeWeeklyDigest([], NOW), 'en')).toContain(
      'No notifications recorded',
    )
    const { subject, body } = digestEmailCopy(digest, 'https://example.ro/', 'en')
    expect(subject).toContain('Your last 7 days')
    expect(body).toContain('https://example.ro/en/properties/apartament-floreasca-2-camere')
    expect(body).toContain('no automatic weekly send scheduled yet')
    expect(body).toContain('Nothing is machine-translated')
    // Recorded item copy keeps its creation language.
    expect(body).toContain('Preț redus')
  })
})
