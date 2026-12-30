import { describe, expect, it } from 'vitest'
import {
  BASIC_SHARE_FIELDS,
  buildSharedTenantView,
  emptyTenantProfile,
  generateTenantShareToken,
  hashTenantShareToken,
  isTenantProfileMissingError,
  isTenantShareTokenFormat,
  normalizeSharedFields,
  normalizeSharedTenantProfile,
  normalizeTenantProfile,
  normalizeZones,
  shareExpiryFromDays,
  tenantProfileCompleteness,
  tenantShareState,
  validateTenantProfile,
  type TenantContact,
  type TenantProfile,
} from './tenant-profile'

const contact: TenantContact = {
  name: 'Ana Pop',
  email: 'ana@example.ro',
  phone: '+40 700 000 000',
}

function filled(): TenantProfile {
  return {
    ...emptyTenantProfile(),
    intro: 'Caut un apartament liniștit.',
    householdSize: 2,
    hasPets: false,
    smoking: false,
    employmentStatus: 'employed',
    occupation: 'Designer',
    incomeBand: '2000_3500',
    monthlyBudgetMax: 650,
    moveInDate: '2027-02-01',
    leaseTermMonths: 12,
    preferredZones: ['Cotroceni', 'Drumul Taberei'],
    referencesNote: 'Referință de la proprietarul anterior, la cerere.',
  }
}

describe('defaults are private', () => {
  it('starts unshared with no fields selected', () => {
    const profile = emptyTenantProfile()
    expect(profile.shareEnabled).toBe(false)
    expect(profile.sharedFields).toEqual([])
    expect(profile.hasShareToken).toBe(false)
    expect(tenantShareState(profile)).toBe('disabled')
    expect(buildSharedTenantView(profile, contact).entries).toEqual([])
  })

  it('basic preset never includes contact data', () => {
    expect(BASIC_SHARE_FIELDS).not.toContain('email')
    expect(BASIC_SHARE_FIELDS).not.toContain('phone')
  })
})

describe('buildSharedTenantView', () => {
  it('includes only explicitly selected fields', () => {
    const { entries } = buildSharedTenantView(filled(), contact, ['name', 'budget'])
    expect(entries.map((e) => e.field)).toEqual(['name', 'budget'])
    expect(entries[1]?.value).toContain('650')
  })

  it('never includes email/phone unless explicitly selected', () => {
    const allButContact = buildSharedTenantView(filled(), contact, [
      'name', 'intro', 'household', 'pets', 'smoking', 'employment',
      'occupation', 'incomeBand', 'budget', 'moveIn', 'leaseTerm',
      'zones', 'references',
    ])
    const values = allButContact.entries.map((e) => e.value).join(' ')
    expect(values).not.toContain(contact.email)
    expect(values).not.toContain(contact.phone)

    const withContact = buildSharedTenantView(filled(), contact, ['email', 'phone'])
    expect(withContact.entries.map((e) => e.value)).toEqual([
      contact.email,
      contact.phone,
    ])
  })

  it('reports selected-but-empty fields instead of inventing values', () => {
    const { entries, selectedButEmpty } = buildSharedTenantView(
      emptyTenantProfile(),
      contact,
      ['intro', 'budget', 'name'],
    )
    expect(entries.map((e) => e.field)).toEqual(['name'])
    expect(selectedButEmpty).toEqual(['intro', 'budget'])
  })
})

describe('normalizeSharedTenantProfile (RPC defense in depth)', () => {
  const row = {
    intro: 'Salut',
    household_size: 2,
    monthly_budget_max: '600',
    name: 'Ana Pop',
    email: 'ana@example.ro',
    phone: '+40 700 000 000',
    share_enabled: true,
    shared_fields: ['name', 'intro'],
    share_token_hash: 'a'.repeat(64),
  }

  it('drops email/phone present in the row but not selected', () => {
    const view = normalizeSharedTenantProfile(row)
    expect(view?.entries.map((e) => e.field)).toEqual(['name', 'intro'])
    expect(JSON.stringify(view)).not.toContain('ana@example.ro')
  })

  it('returns null when sharing is off, fieldless, or expired', () => {
    expect(normalizeSharedTenantProfile({ ...row, share_enabled: false })).toBeNull()
    expect(normalizeSharedTenantProfile({ ...row, shared_fields: [] })).toBeNull()
    expect(
      normalizeSharedTenantProfile(
        { ...row, share_expires_at: '2026-01-01T00:00:00Z' },
        new Date('2026-06-01T00:00:00Z'),
      ),
    ).toBeNull()
  })

  it('ignores unknown shared-field keys from the row', () => {
    expect(normalizeSharedFields(['name', 'password', 'email', 'name'])).toEqual([
      'name',
      'email',
    ])
    expect(normalizeSharedFields('name')).toEqual([])
  })
})

describe('normalizeTenantProfile', () => {
  it('drops invalid enum/number/date values instead of clamping', () => {
    const profile = normalizeTenantProfile({
      household_size: 99,
      employment_status: 'verified_rich',
      income_band: 'exact_12345',
      monthly_budget_max: -5,
      move_in_date: '2027-02-30',
      lease_term_months: 0,
      budget_currency: 'USD',
      has_pets: 'yes',
    })
    expect(profile.householdSize).toBeNull()
    expect(profile.employmentStatus).toBeNull()
    expect(profile.incomeBand).toBeNull()
    expect(profile.monthlyBudgetMax).toBeNull()
    expect(profile.moveInDate).toBe('')
    expect(profile.leaseTermMonths).toBeNull()
    expect(profile.budgetCurrency).toBe('EUR')
    expect(profile.hasPets).toBeNull()
  })

  it('dedupes and caps zones', () => {
    expect(normalizeZones([' Titan ', 'titan', '', 'Dristor'])).toEqual([
      'Titan',
      'Dristor',
    ])
    expect(normalizeZones('Titan, Dristor')).toEqual(['Titan', 'Dristor'])
  })
})

describe('validation and completeness', () => {
  it('flags out-of-range draft values, accepts a filled profile', () => {
    expect(validateTenantProfile(filled())).toEqual({})
    const errors = validateTenantProfile({
      ...filled(),
      householdSize: 0,
      monthlyBudgetMax: -1,
      moveInDate: '01.02.2027',
      leaseTermMonths: 121,
    })
    expect(Object.keys(errors).sort()).toEqual([
      'householdSize',
      'leaseTermMonths',
      'monthlyBudgetMax',
      'moveInDate',
    ])
  })

  it('completeness is filled/total, not a score', () => {
    expect(tenantProfileCompleteness(emptyTenantProfile())).toEqual({
      filled: 0,
      total: 7,
    })
    expect(tenantProfileCompleteness(filled())).toEqual({ filled: 7, total: 7 })
  })
})

describe('share state and expiry', () => {
  it('walks disabled → no_fields → no_token → expired → active', () => {
    const base = { ...filled(), shareEnabled: true }
    expect(tenantShareState({ ...base, sharedFields: [] })).toBe('no_fields')
    expect(tenantShareState({ ...base, sharedFields: ['name'] })).toBe('no_token')
    const withToken = { ...base, sharedFields: ['name'] as const, hasShareToken: true }
    expect(
      tenantShareState(
        { ...withToken, sharedFields: ['name'], shareExpiresAt: '2026-01-01T00:00:00Z' },
        new Date('2026-06-01T00:00:00Z'),
      ),
    ).toBe('expired')
    expect(tenantShareState({ ...withToken, sharedFields: ['name'] })).toBe('active')
  })

  it('computes expiry instants, null means none chosen', () => {
    const now = new Date('2026-12-30T00:00:00Z')
    expect(shareExpiryFromDays(7, now)).toBe('2027-01-06T00:00:00.000Z')
    expect(shareExpiryFromDays(null, now)).toBeNull()
  })
})

describe('share token', () => {
  it('generates the prefixed format from injected randomness', () => {
    const token = generateTenantShareToken((length) => new Uint8Array(length).fill(7))
    expect(isTenantShareTokenFormat(token)).toBe(true)
    expect(token.startsWith('hqs_tenant_')).toBe(true)
    expect(() => generateTenantShareToken(() => new Uint8Array(3))).toThrow()
    expect(isTenantShareTokenFormat('hqs_tenant_short')).toBe(false)
  })

  it('hashes to sha256 hex (the only stored form)', async () => {
    const hash = await hashTenantShareToken('hqs_tenant_example')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(await hashTenantShareToken('hqs_tenant_example')).toBe(hash)
    expect(await hashTenantShareToken('hqs_tenant_other')).not.toBe(hash)
  })
})

describe('pre-migration grace detection', () => {
  it('recognises missing table/RPC errors only', () => {
    expect(isTenantProfileMissingError({ code: '42P01' })).toBe(true)
    expect(isTenantProfileMissingError({ code: 'PGRST205' })).toBe(true)
    expect(
      isTenantProfileMissingError({ message: 'relation "tenant_profiles" does not exist' }),
    ).toBe(true)
    expect(isTenantProfileMissingError({ code: '42501', message: 'denied' })).toBe(false)
    expect(isTenantProfileMissingError(null)).toBe(false)
  })
})
