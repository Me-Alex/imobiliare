import { describe, expect, it } from 'vitest'
import { COIN_EARN_RULES } from '@/lib/constants'
import { computeStatsBasis } from '@/lib/admin-dashboard'
import { VERIFIED_EARN_ACTIONS } from '@/views/monede/monede-shared'

/**
 * Earn rules shown to users must match live server award paths:
 * welcome bonus (wallet creation), daily claim RPC (+ streak bonus),
 * favorite insert trigger, appointment confirmed/completed trigger.
 * view/newsletter/add-property awards were revoked in
 * 20260722172239_secure_coin_awards.sql and must not reappear.
 */
describe('coin earn rules honesty', () => {
  it('only promises actions with a live award path', () => {
    expect(Object.keys(COIN_EARN_RULES).sort()).toEqual([
      'book_viewing',
      'complete_viewing',
      'daily_login',
      'daily_streak_bonus',
      'favorite',
      'welcome_bonus',
    ])
  })

  it('amounts match the SQL award amounts', () => {
    expect(COIN_EARN_RULES.welcome_bonus.coins).toBe(25)
    expect(COIN_EARN_RULES.daily_login.coins).toBe(5)
    expect(COIN_EARN_RULES.daily_streak_bonus.coins).toBe(10)
    expect(COIN_EARN_RULES.favorite.coins).toBe(3)
    expect(COIN_EARN_RULES.book_viewing.coins).toBe(15)
    expect(COIN_EARN_RULES.complete_viewing.coins).toBe(25)
  })

  it('verified set equals the promised rules', () => {
    expect([...VERIFIED_EARN_ACTIONS].sort()).toEqual(Object.keys(COIN_EARN_RULES).sort())
  })
})

describe('admin stats basis', () => {
  it('flags windows that hit their limit as truncated', () => {
    const basis = computeStatsBasis({ users: 200, properties: 37, leads: 200 })
    expect(basis.truncated).toEqual(['users', 'leads'])
    expect(basis.limits.users).toBe(200)
  })

  it('reports no truncation below limits', () => {
    expect(computeStatsBasis({ users: 3 }).truncated).toEqual([])
  })
})
