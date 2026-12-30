import { describe, expect, it } from 'vitest'
import {
  declaredTrustSummaryLines,
  hasDeclaredTrustFields,
  isTrustSchemaMissingError,
  stripTrustColumns,
  trustFieldsFromSupabaseRow,
  trustFieldsToSupabaseRow,
  trustFormFieldsFromProperty,
  validateTrustFields,
} from './trust-fields'

describe('validateTrustFields', () => {
  it('empty input is valid and fully undeclared', () => {
    const result = validateTrustFields({})
    expect(result.ok).toBe(true)
    expect(hasDeclaredTrustFields(result.value)).toBe(false)
    expect(result.value.commissionType).toBeNull()
    expect(result.value.monthlyCosts).toBeNull()
  })

  it('normalizes a full declared set, comma decimals included', () => {
    const result = validateTrustFields({
      responsibleName: '  Ana Popescu ',
      responsibleRole: 'agent',
      commissionType: 'PERCENT',
      commissionPercent: '2,5',
      commissionPayer: 'BUYER',
      monthlyCosts: '450',
      energyClass: 'b',
      cadastreStatus: 'REGISTERED',
      cadastralNumber: '123456',
      documentsStatus: 'AVAILABLE',
    })
    expect(result.ok).toBe(true)
    expect(result.value.responsibleName).toBe('Ana Popescu')
    expect(result.value.responsibleRole).toBe('AGENT')
    expect(result.value.commissionPercent).toBe(2.5)
    expect(result.value.monthlyCosts).toBe(450)
    expect(result.value.monthlyCostsCurrency).toBe('RON')
    expect(result.value.energyClass).toBe('B')
  })

  it('rejects verification fields from owner/agent input', () => {
    for (const input of [
      { trustVerificationStatus: 'VERIFIED' },
      { verifiedAt: '2026-12-28T00:00:00Z' },
      { trust_verified_at: '2026-12-28T00:00:00Z' },
      { trustVerificationNote: 'ok' },
    ]) {
      const result = validateTrustFields(input)
      expect(result.ok).toBe(false)
      expect(result.errors.join(' ')).toContain('administrator')
    }
  })

  it('enforces commission consistency and ranges', () => {
    expect(validateTrustFields({ commissionType: 'PERCENT' }).ok).toBe(false)
    expect(validateTrustFields({ commissionType: 'PERCENT', commissionPercent: 0 }).ok).toBe(false)
    expect(validateTrustFields({ commissionType: 'PERCENT', commissionPercent: 31 }).ok).toBe(false)
    expect(validateTrustFields({ commissionType: 'FIXED', commissionAmount: -5 }).ok).toBe(false)
    const none = validateTrustFields({
      commissionType: 'NONE',
      commissionPercent: 2,
      commissionPayer: 'BUYER',
    })
    expect(none.ok).toBe(true)
    expect(none.value.commissionPercent).toBeNull()
    expect(none.value.commissionPayer).toBeNull()
    const inferred = validateTrustFields({ commissionPercent: 2 })
    expect(inferred.value.commissionType).toBe('PERCENT')
  })

  it('enforces energy class A-G, enums, and sane ranges', () => {
    expect(validateTrustFields({ energyClass: 'H' }).ok).toBe(false)
    expect(validateTrustFields({ energyClass: 'A+' }).ok).toBe(false)
    expect(validateTrustFields({ cadastreStatus: 'MAYBE' }).ok).toBe(false)
    expect(validateTrustFields({ documentsStatus: 'YES' }).ok).toBe(false)
    expect(validateTrustFields({ monthlyCosts: -1 }).ok).toBe(false)
    expect(validateTrustFields({ monthlyCosts: 'mult' }).ok).toBe(false)
    expect(validateTrustFields({ responsibleRole: 'OWNER' }).ok).toBe(false)
    expect(validateTrustFields({ energyCertificateExpiresAt: 'nu-e-data' }).ok).toBe(false)
  })
})

describe('supabase mapping', () => {
  it('round-trips declared fields through the row shape', () => {
    const { value } = validateTrustFields({
      responsibleName: 'Ana Popescu',
      responsibleRole: 'AGENT',
      commissionType: 'FIXED',
      commissionAmount: 1500,
      monthlyCosts: 450,
      energyClass: 'B',
      cadastreStatus: 'PENDING',
    })
    const row = trustFieldsToSupabaseRow(value)
    expect(row.commission_type).toBe('FIXED')
    expect(row).not.toHaveProperty('trust_verification_status')
    const back = trustFieldsFromSupabaseRow({
      ...row,
      trust_verification_status: 'UNVERIFIED',
      trust_verified_at: null,
      trust_reviewed_at: null,
    })
    expect(back.responsibleName).toBe('Ana Popescu')
    expect(back.commissionAmount).toBe(1500)
    expect(back.monthlyCosts).toBe(450)
    expect(back.energyClass).toBe('B')
    expect(back.verifiedAt).toBeNull()
  })

  it('pre-migration rows (no trust columns) map to honest absence', () => {
    expect(trustFieldsFromSupabaseRow({ id: 'x', title: 'Anunț' })).toEqual({})
  })

  it('verifiedAt is exposed only for VERIFIED rows', () => {
    const base = { commission_type: 'NONE', trust_verified_at: '2026-12-20T00:00:00Z' }
    expect(trustFieldsFromSupabaseRow({ ...base, trust_verification_status: 'VERIFIED' }).verifiedAt)
      .toBe('2026-12-20T00:00:00Z')
    expect(trustFieldsFromSupabaseRow({ ...base, trust_verification_status: 'REJECTED' }).verifiedAt)
      .toBeNull()
    expect(trustFieldsFromSupabaseRow({ ...base, trust_verification_status: 'UNVERIFIED' }).verifiedAt)
      .toBeNull()
  })

  it('detects the pre-migration missing-column errors', () => {
    expect(isTrustSchemaMissingError({
      code: 'PGRST204',
      message: "Could not find the 'commission_type' column of 'properties' in the schema cache",
    })).toBe(true)
    expect(isTrustSchemaMissingError({
      code: '42703',
      message: 'column properties.monthly_costs does not exist',
    })).toBe(true)
    expect(isTrustSchemaMissingError({ code: '23505', message: 'duplicate key value' })).toBe(false)
    expect(isTrustSchemaMissingError(null)).toBe(false)
  })

  it('strips trust columns for the pre-migration write retry', () => {
    const stripped = stripTrustColumns({ title: 'x', commission_type: 'NONE', trust_verified_at: 'y' })
    expect(stripped).toEqual({ title: 'x' })
  })
})

describe('summaries and form shape', () => {
  it('summarizes declared fields in Romanian for the admin queue', () => {
    const lines = declaredTrustSummaryLines({
      responsibleName: 'Ana Popescu',
      responsibleRole: 'AGENT',
      commissionType: 'PERCENT',
      commissionPercent: 2,
      commissionPayer: 'BUYER',
      monthlyCosts: 450,
      monthlyCostsCurrency: 'RON',
      energyClass: 'B',
      cadastreStatus: 'REGISTERED',
      cadastralNumber: '123456',
    })
    expect(lines.join('\n')).toContain('Responsabil: Ana Popescu (agent)')
    expect(lines.join('\n')).toContain('Comision: 2%, plătește cumpărătorul')
    expect(lines.join('\n')).toContain('Costuri lunare: 450 RON')
    expect(lines.join('\n')).toContain('Intabulat')
    expect(declaredTrustSummaryLines({})).toEqual([])
  })

  it('converts property fields back to form strings', () => {
    const form = trustFormFieldsFromProperty({
      commissionType: 'PERCENT',
      commissionPercent: 2.5,
      monthlyCosts: 450,
      energyCertificateExpiresAt: '2030-01-15T00:00:00Z',
    })
    expect(form.commissionPercent).toBe('2.5')
    expect(form.monthlyCosts).toBe('450')
    expect(form.energyCertificateExpiresAt).toBe('2030-01-15')
    expect(form.responsibleName).toBe('')
  })
})

describe('rental terms (Phase 21)', () => {
  it('validates and normalizes a full declared rental set', () => {
    const result = validateTrustFields({
      rentalDepositAmount: '700',
      rentalDepositCurrency: 'eur',
      rentalAdvanceMonths: '1',
      rentalLeaseTermMonths: 12,
      rentalUtilitiesStatus: 'partially_included',
      rentalUtilitiesNote: ' internet inclus ',
      rentalFurnishedStatus: 'FURNISHED',
      rentalAvailableFrom: '2027-01-15',
      rentalPetsAllowed: 'false',
      rentalTermsNote: 'Garanția se restituie în 15 zile.',
    })
    expect(result.ok).toBe(true)
    expect(result.value.rentalDepositAmount).toBe(700)
    expect(result.value.rentalDepositCurrency).toBe('EUR')
    expect(result.value.rentalUtilitiesStatus).toBe('PARTIALLY_INCLUDED')
    expect(result.value.rentalUtilitiesNote).toBe('internet inclus')
    expect(result.value.rentalPetsAllowed).toBe(false)
    expect(hasDeclaredTrustFields(result.value)).toBe(true)
  })

  it('deposit 0 is a declared answer; deposit without currency is an error', () => {
    const zero = validateTrustFields({ rentalDepositAmount: 0, rentalDepositCurrency: 'EUR' })
    expect(zero.ok).toBe(true)
    expect(zero.value.rentalDepositAmount).toBe(0)
    expect(hasDeclaredTrustFields(zero.value)).toBe(true)
    expect(validateTrustFields({ rentalDepositAmount: 700 }).ok).toBe(false)
    expect(validateTrustFields({ rentalDepositAmount: -1, rentalDepositCurrency: 'EUR' }).ok).toBe(false)
    // Currency alone, without an amount, is not a declaration.
    const currencyOnly = validateTrustFields({ rentalDepositCurrency: 'EUR' })
    expect(currencyOnly.ok).toBe(true)
    expect(currencyOnly.value.rentalDepositCurrency).toBeNull()
  })

  it('rejects out-of-range months, bad enums and bad dates', () => {
    expect(validateTrustFields({ rentalAdvanceMonths: 13 }).ok).toBe(false)
    expect(validateTrustFields({ rentalAdvanceMonths: 1.5 }).ok).toBe(false)
    expect(validateTrustFields({ rentalLeaseTermMonths: 0 }).ok).toBe(false)
    expect(validateTrustFields({ rentalUtilitiesStatus: 'SOMETIMES' }).ok).toBe(false)
    expect(validateTrustFields({ rentalFurnishedStatus: 'LUXURY' }).ok).toBe(false)
    expect(validateTrustFields({ rentalAvailableFrom: 'nu-e-data' }).ok).toBe(false)
    expect(validateTrustFields({ rentalPetsAllowed: 'maybe' }).ok).toBe(false)
  })

  it('round-trips through the Supabase row shape', () => {
    const { value } = validateTrustFields({
      rentalDepositAmount: 700,
      rentalDepositCurrency: 'EUR',
      rentalLeaseTermMonths: 12,
      rentalUtilitiesStatus: 'EXCLUDED',
      rentalPetsAllowed: true,
    })
    const row = trustFieldsToSupabaseRow(value)
    expect(row.rental_deposit_amount).toBe(700)
    expect(row.rental_pets_allowed).toBe(true)
    const back = trustFieldsFromSupabaseRow({ ...row, trust_verification_status: 'UNVERIFIED' })
    expect(back.rentalDepositAmount).toBe(700)
    expect(back.rentalLeaseTermMonths).toBe(12)
    expect(back.rentalUtilitiesStatus).toBe('EXCLUDED')
    expect(back.rentalPetsAllowed).toBe(true)
    // Pre-migration row (no trust columns at all) stays honestly absent.
    expect(trustFieldsFromSupabaseRow({ id: 'x' })).toEqual({})
    // Missing-column errors name the rental columns too.
    expect(isTrustSchemaMissingError({
      code: 'PGRST204',
      message: "Could not find the 'rental_deposit_amount' column of 'properties' in the schema cache",
    })).toBe(true)
    expect(stripTrustColumns({ ...row, title: 'x' })).toEqual({ title: 'x' })
  })

  it('summary lines and form shape carry rental terms', () => {
    const lines = declaredTrustSummaryLines({
      rentalDepositAmount: 0,
      rentalDepositCurrency: 'EUR',
      rentalAdvanceMonths: 1,
      rentalLeaseTermMonths: 12,
      rentalUtilitiesStatus: 'INCLUDED',
      rentalPetsAllowed: false,
    })
    expect(lines.join('\n')).toContain('fără garanție')
    expect(lines.join('\n')).toContain('Durată minimă contract: 12 luni')
    expect(lines.join('\n')).toContain('incluse în chirie')
    expect(lines.join('\n')).toContain('neacceptate')
    const form = trustFormFieldsFromProperty({ rentalDepositAmount: 700, rentalPetsAllowed: true })
    expect(form.rentalDepositAmount).toBe('700')
    expect(form.rentalPetsAllowed).toBe('true')
  })
})
