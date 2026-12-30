import { describe, expect, it } from 'vitest'
import {
  buildOfferChain, dealOfferDedupeKey, dealOfferNotificationCopy,
  isOfferTermsSchemaMissingError, offerEffectiveState, offerTermsSummaryLines,
  validateOfferTerms, type OfferChainSource,
} from './offer-workflow'

const NOW = new Date('2026-12-29T12:00:00Z')
const future = '2027-01-01T12:00:00Z'

describe('validateOfferTerms', () => {
  it('accepts full structured terms and normalizes them', () => {
    expect(validateOfferTerms({
      expiresAt: future, depositAmount: '10000', financingType: 'MIXED',
      closingTargetDate: '2027-03-01', conditions: '  Sub rezerva creditului. ',
    }, 145000, NOW)).toEqual({
      ok: true,
      terms: {
        expiresAt: '2027-01-01T12:00:00.000Z', depositAmount: 10000, financingType: 'MIXED',
        closingTargetDate: '2027-03-01', conditions: 'Sub rezerva creditului.',
      },
    })
  })

  it('keeps unspecified terms null instead of inventing defaults', () => {
    const result = validateOfferTerms({ expiresAt: future }, 145000, NOW)
    expect(result.ok && result.terms).toEqual({
      expiresAt: '2027-01-01T12:00:00.000Z', depositAmount: null, financingType: null,
      closingTargetDate: null, conditions: null,
    })
  })

  it('requires a future expiry within the cap', () => {
    expect(validateOfferTerms({}, 1, NOW).ok).toBe(false)
    expect(validateOfferTerms({ expiresAt: '2026-12-29T11:00:00Z' }, 1, NOW).ok).toBe(false)
    expect(validateOfferTerms({ expiresAt: '2027-12-29T12:00:00Z' }, 1, NOW).ok).toBe(false)
  })

  it('rejects deposit above the offer, bad financing and past closing', () => {
    expect(validateOfferTerms({ expiresAt: future, depositAmount: 200 }, 100, NOW).ok).toBe(false)
    expect(validateOfferTerms({ expiresAt: future, depositAmount: -1 }, 100, NOW).ok).toBe(false)
    expect(validateOfferTerms({ expiresAt: future, financingType: 'CRYPTO' }, 100, NOW).ok).toBe(false)
    expect(validateOfferTerms({ expiresAt: future, closingTargetDate: '2026-12-01' }, 100, NOW).ok).toBe(false)
    expect(validateOfferTerms({ expiresAt: future, closingTargetDate: '2027-02-30' }, 100, NOW).ok).toBe(false)
    expect(validateOfferTerms({ expiresAt: future, conditions: 'x'.repeat(1001) }, 100, NOW).ok).toBe(false)
  })

  it('allows a declared zero deposit (distinct from unspecified)', () => {
    const result = validateOfferTerms({ expiresAt: future, depositAmount: 0 }, 100, NOW)
    expect(result.ok && result.terms.depositAmount).toBe(0)
  })
})

describe('schema-missing detection', () => {
  it('matches PostgREST/Postgres missing terms columns only', () => {
    expect(isOfferTermsSchemaMissingError({ code: 'PGRST204', message: "Could not find the 'deposit_amount' column" })).toBe(true)
    expect(isOfferTermsSchemaMissingError({ code: '42703', message: 'column property_offers.conditions does not exist' })).toBe(true)
    expect(isOfferTermsSchemaMissingError({ code: '42501', message: 'permission denied for deposit_amount' })).toBe(false)
    expect(isOfferTermsSchemaMissingError({ code: 'PGRST204', message: "Could not find the 'rental_deposit' column" })).toBe(false)
    expect(isOfferTermsSchemaMissingError(null)).toBe(false)
  })

  it('summarizes terms as text for the pre-migration fallback', () => {
    expect(offerTermsSummaryLines({
      expiresAt: future, depositAmount: 5000, financingType: 'CASH',
      closingTargetDate: null, conditions: 'Liber la predare.',
    }, 'EUR')).toEqual([
      'Avans propus: 5000 EUR',
      'Finanțare: Numerar (fonduri proprii)',
      'Condiții: Liber la predare.',
    ])
  })
})

const offer = (overrides: Partial<OfferChainSource>): OfferChainSource => ({
  id: 'o1', offer_kind: 'OFFER', offer_price: 140000, list_price: 150000,
  currency: 'EUR', status: 'SUBMITTED', created_at: '2026-12-28T10:00:00Z',
  ...overrides,
})

describe('buildOfferChain', () => {
  it('orders chronologically with parent depth, sides and deltas', () => {
    const chain = buildOfferChain([
      offer({ id: 'o3', parent_offer_id: 'o2', offer_price: 146000, status: 'SUBMITTED', created_at: '2026-12-29T10:00:00Z', expires_at: '2026-12-30T10:00:00Z' }),
      offer({ id: 'o1', status: 'COUNTERED' }),
      offer({ id: 'o2', parent_offer_id: 'o1', offer_kind: 'COUNTER_OFFER', offer_price: 148000, status: 'COUNTERED', created_at: '2026-12-28T18:00:00Z' }),
    ], NOW)
    expect(chain.map(entry => entry.offer.id)).toEqual(['o1', 'o2', 'o3'])
    expect(chain.map(entry => entry.depth)).toEqual([0, 1, 2])
    expect(chain.map(entry => entry.side)).toEqual(['client', 'owner-side', 'client'])
    expect(chain[1]?.deltaFromParent).toBe(8000)
    expect(chain[2]?.deltaFromParent).toBe(-2000)
    expect(chain[0]?.deltaFromListPercent ?? NaN).toBeCloseTo(-6.67, 1)
    expect(chain[2]?.expiringSoon).toBe(true)
  })

  it('never converts across currencies and flags a missing parent', () => {
    const chain = buildOfferChain([
      offer({ id: 'o1', currency: 'USD', status: 'COUNTERED' }),
      offer({ id: 'o2', parent_offer_id: 'o1', offer_kind: 'COUNTER_OFFER', created_at: '2026-12-29T09:00:00Z' }),
      offer({ id: 'o3', parent_offer_id: 'elsewhere', created_at: '2026-12-29T11:00:00Z' }),
    ], NOW)
    expect(chain[1]?.deltaFromParent).toBeNull()
    expect(chain[2]?.parentMissing).toBe(true)
    expect(chain[2]?.deltaFromParent).toBeNull()
  })

  it('survives parent cycles', () => {
    const chain = buildOfferChain([
      offer({ id: 'o1', parent_offer_id: 'o2' }),
      offer({ id: 'o2', parent_offer_id: 'o1', created_at: '2026-12-29T09:00:00Z' }),
    ], NOW)
    expect(chain).toHaveLength(2)
  })

  it('exposes recorded terms and drops unknown financing values', () => {
    const [entry] = buildOfferChain([offer({
      deposit_amount: '7000', financing_type: 'MORTGAGE',
      closing_target_date: '2027-03-01', conditions: 'Cu credit aprobat.',
    })], NOW)
    expect(entry?.terms).toEqual({
      depositAmount: 7000, financingType: 'MORTGAGE',
      closingTargetDate: '2027-03-01', conditions: 'Cu credit aprobat.',
    })
    const [unknown] = buildOfferChain([offer({ financing_type: 'BARTER' })], NOW)
    expect(unknown?.terms.financingType).toBeNull()
  })
})

describe('offerEffectiveState', () => {
  it('labels a past-expiry actionable offer as expired-pending, not rewritten', () => {
    expect(offerEffectiveState({ status: 'SUBMITTED', expires_at: '2026-12-29T11:00:00Z' }, NOW)).toBe('EXPIRED_PENDING')
    expect(offerEffectiveState({ status: 'SUBMITTED', expires_at: future }, NOW)).toBe('SUBMITTED')
    expect(offerEffectiveState({ status: 'ACCEPTED', expires_at: '2026-12-01T00:00:00Z' }, NOW)).toBe('ACCEPTED')
    expect(offerEffectiveState({ status: 'WEIRD' }, NOW)).toBe('OTHER')
  })
})

describe('notification copy', () => {
  it('keeps amounts out and states the acceptance honesty note', () => {
    const accepted = dealOfferNotificationCopy({ offerKind: 'OFFER', status: 'ACCEPTED', propertyTitle: 'Apartament Test' })
    expect(accepted.title).toContain('acceptată în dosar')
    expect(accepted.message).toContain('Nu înlocuiește contractul')
    const fresh = dealOfferNotificationCopy({ offerKind: 'COUNTER_OFFER', status: 'SUBMITTED', propertyTitle: 'Apartament Test' })
    expect(fresh.title).toContain('contraofertă nouă')
    expect(fresh.message).not.toMatch(/\d{4,}/)
  })

  it('dedupes per offer, status and recipient', () => {
    expect(dealOfferDedupeKey('o1', 'submitted', ' A@Example.Test ')).toBe('deal-offer:o1:SUBMITTED:a@example.test')
  })
})
