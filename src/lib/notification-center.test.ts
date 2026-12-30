import { describe, expect, it } from 'vitest'
import {
  categoryForKind,
  countByCategory,
  filterNotifications,
  groupNotificationsByCategory,
  groupNotificationsByDay,
  safeNotificationHref,
  type NotificationCenterItem,
} from './notification-center'

function item(
  partial: Partial<NotificationCenterItem> & { id: string },
): NotificationCenterItem {
  return {
    kind: 'price_drop',
    title: 'Titlu',
    message: 'Mesaj',
    read: false,
    createdAt: '2026-12-30T10:00:00.000Z',
    ...partial,
  }
}

describe('categoryForKind', () => {
  it('maps every verified sender kind', () => {
    expect(categoryForKind('price_drop')).toBe('alerts')
    expect(categoryForKind('new_listing')).toBe('alerts')
    expect(categoryForKind('new_match')).toBe('alerts')
    expect(categoryForKind('saved_search_new')).toBe('saved_search')
    expect(categoryForKind('saved_search_price_drop')).toBe('saved_search')
    expect(categoryForKind('viewing_request')).toBe('viewing')
    expect(categoryForKind('deal_message')).toBe('deal_message')
    expect(categoryForKind('deal_offer')).toBe('offer')
    expect(categoryForKind('weekly_digest')).toBe('digest')
  })
  it('legacy local types and unknowns fall back honestly', () => {
    expect(categoryForKind('vizionare_scheduled')).toBe('viewing')
    expect(categoryForKind('document_signed')).toBe('other')
    expect(categoryForKind('whatever')).toBe('other')
    expect(categoryForKind(null)).toBe('other')
    expect(categoryForKind(undefined)).toBe('other')
  })
})

describe('filterNotifications + countByCategory', () => {
  const items = [
    item({ id: '1', kind: 'price_drop', title: 'Preț scăzut' }),
    item({ id: '2', kind: 'deal_message', read: true, title: 'Mesaj nou' }),
    item({ id: '3', kind: 'deal_offer', title: 'Ofertă acceptată' }),
    item({ id: '4', kind: 'saved_search_new', title: 'Anunț nou' }),
  ]
  it('filters by category, unread and query together', () => {
    expect(
      filterNotifications(items, { category: 'deal_message', unreadOnly: false, query: '' })
        .map((entry) => entry.id),
    ).toEqual(['2'])
    expect(
      filterNotifications(items, { category: 'all', unreadOnly: true, query: '' })
        .map((entry) => entry.id),
    ).toEqual(['1', '3', '4'])
    expect(
      filterNotifications(items, { category: 'all', unreadOnly: false, query: 'ofertă' })
        .map((entry) => entry.id),
    ).toEqual(['3'])
    expect(
      filterNotifications(items, { category: 'digest', unreadOnly: false, query: '' }),
    ).toEqual([])
  })
  it('counts are derived from the items passed in', () => {
    const counts = countByCategory(items)
    expect(counts.find((entry) => entry.category === 'alerts')).toEqual({
      category: 'alerts',
      total: 1,
      unread: 1,
    })
    expect(counts.find((entry) => entry.category === 'deal_message')).toEqual({
      category: 'deal_message',
      total: 1,
      unread: 0,
    })
    expect(counts.find((entry) => entry.category === 'digest')?.total).toBe(0)
    expect(countByCategory([]).every((entry) => entry.total === 0)).toBe(true)
  })
})

describe('groupNotificationsByDay', () => {
  const now = new Date('2026-12-30T12:00:00.000Z') // 14:00 Bucharest
  it('groups Azi/Ieri/older in Europe/Bucharest days, newest first', () => {
    const groups = groupNotificationsByDay(
      [
        item({ id: 'old', createdAt: '2026-12-20T10:00:00.000Z' }),
        item({ id: 'today', createdAt: '2026-12-30T08:00:00.000Z' }),
        // 23:30 UTC on the 29th is already the 30th in Bucharest.
        item({ id: 'late-utc', createdAt: '2026-12-29T23:30:00.000Z', read: true }),
        item({ id: 'yesterday', createdAt: '2026-12-29T10:00:00.000Z' }),
      ],
      now,
    )
    expect(groups.map((group) => group.label)).toEqual([
      'Azi',
      'Ieri',
      expect.stringContaining('20 decembrie 2026'),
    ])
    expect(groups[0]?.items.map((entry) => entry.id)).toEqual(['today', 'late-utc'])
    expect(groups[0]?.unread).toBe(1)
  })
  it('undated items get a final Fără dată group, never dropped', () => {
    const groups = groupNotificationsByDay(
      [item({ id: 'bad', createdAt: 'not-a-date' }), item({ id: 'ok' })],
      now,
    )
    expect(groups.map((group) => group.key)).toEqual(['2026-12-30', 'undated'])
    expect(groups[1]?.label).toBe('Fără dată')
  })
})

describe('groupNotificationsByCategory', () => {
  it('taxonomy order, empty categories omitted, unread counted', () => {
    const groups = groupNotificationsByCategory([
      item({ id: '1', kind: 'deal_offer' }),
      item({ id: '2', kind: 'price_drop', read: true }),
      item({ id: '3', kind: 'price_drop' }),
    ])
    expect(groups.map((group) => group.key)).toEqual(['alerts', 'offer'])
    expect(groups[0]?.label).toBe('Alerte de preț')
    expect(groups[0]?.unread).toBe(1)
    expect(groupNotificationsByCategory([])).toEqual([])
  })
})

describe('safeNotificationHref (Phase 40)', () => {
  it('allows plain same-origin paths', () => {
    expect(safeNotificationHref('/cont/tranzactii?deal=abc')).toBe('/cont/tranzactii?deal=abc')
    expect(safeNotificationHref('/proprietati/studio-unirii')).toBe('/proprietati/studio-unirii')
  })
  it('rejects absolute, protocol-relative and scheme hrefs', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example',
      'javascript:alert(1)', 'data:text/html,x', '', 'cont/profil', null, undefined, 42]) {
      expect(safeNotificationHref(bad)).toBeNull()
    }
  })
  it('rejects control characters', () => {
    expect(safeNotificationHref('/cont\u0000/profil')).toBeNull()
  })
})
