import { describe, expect, it } from 'vitest'
import {
  buildHandoffPayload,
  isMortgageConsentMissingError,
  mortgageConsentError,
  mortgageHandoffSummary,
  parseMortgageConsentRow,
} from './mortgage-handoff-consent'

const values = {
  name: 'Ana Test', email: 'ana@example.ro', phone: '0700000000',
  propertyPrice: 120000, downPayment: 30000, loanTermYears: 25,
  monthlyIncome: 6000, existingObligations: 500, zoneInterest: 'Floreasca',
}

describe('mortgage handoff consent (Phase 115)', () => {
  it('payload contains only ticked fields', () => {
    const { payload, scope, missing } = buildHandoffPayload(['email', 'propertyPrice'], values)
    expect(scope).toEqual(['email', 'propertyPrice'])
    expect(missing).toEqual([])
    expect(payload).toEqual({ email: 'ana@example.ro', propertyPrice: 120000 })
    expect(payload).not.toHaveProperty('monthlyIncome')
    expect(payload).not.toHaveProperty('phone')
  })

  it('ticked-but-empty fields are reported missing, not invented', () => {
    const { payload, missing } = buildHandoffPayload(['email', 'phone'], { email: 'a@b.ro', phone: '  ' })
    expect(missing).toEqual(['phone'])
    expect(payload).toEqual({ email: 'a@b.ro' })
  })

  it('validation requires explicit consent, a contact channel and sane amounts', () => {
    expect(mortgageConsentError({ selected: ['email'], values, consentChecked: false }))
      .toContain('consimțământul explicit')
    expect(mortgageConsentError({ selected: ['propertyPrice'], values, consentChecked: true }))
      .toContain('emailul sau telefonul')
    expect(mortgageConsentError({
      selected: ['email', 'propertyPrice', 'downPayment'],
      values: { ...values, downPayment: 200000 }, consentChecked: true,
    })).toContain('Avansul nu poate depăși')
    expect(mortgageConsentError({ selected: ['email', 'propertyPrice'], values, consentChecked: true }))
      .toBeNull()
  })

  it('row parse drops out-of-scope payload keys and honours revoke', () => {
    const record = parseMortgageConsentRow({
      id: 'c1', status: 'revoked', scope: ['email', 'bogus'],
      payload: { email: 'a@b.ro', monthlyIncome: 6000 },
      consent_text_version: 'mortgage-handoff-v1',
      created_at: '2027-01-01T00:00:00Z', revoked_at: '2027-01-02T00:00:00Z',
    })
    expect(record?.status).toBe('revoked')
    expect(record?.scope).toEqual(['email'])
    expect(record?.payload).toEqual({ email: 'a@b.ro' })
  })

  it('summary states nothing was sent, and revoked state plainly', () => {
    const granted = mortgageHandoffSummary({
      scope: ['email', 'propertyPrice'],
      payload: { email: 'a@b.ro', propertyPrice: 120000 },
      status: 'granted',
    })
    expect(granted).toContain('nu a trimis nimic')
    expect(granted).toContain('120.000 EUR')
    const revoked = mortgageHandoffSummary({
      scope: ['email'], payload: { email: 'a@b.ro' }, status: 'revoked',
    })
    expect(revoked).toContain('REVOCAT')
  })

  it('missing-table errors are recognised for pre-migration grace', () => {
    expect(isMortgageConsentMissingError({ code: 'PGRST205', message: 'not find table' })).toBe(true)
    expect(isMortgageConsentMissingError({ code: '42501', message: 'denied' })).toBe(false)
  })
})
