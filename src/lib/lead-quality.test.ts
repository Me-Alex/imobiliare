import { describe, expect, it } from 'vitest'
import {
  assessLeadQuality,
  isPlausibleRoPhone,
  normalizeLeadEmail,
  normalizeLeadPhone,
  type LeadQualityInput,
} from './lead-quality'

const lead = (over: Partial<LeadQualityInput>): LeadQualityInput => ({
  id: 'l1', name: 'Ana Pop', email: 'ana@example.ro', phone: '0722123456',
  property_id: 'p1', created_at: '2027-01-01T10:00:00Z', ...over,
})

describe('lead quality normalization', () => {
  it('normalizes RO phone forms to national', () => {
    expect(normalizeLeadPhone('+40 722 123 456')).toBe('0722123456')
    expect(normalizeLeadPhone('0040722123456')).toBe('0722123456')
    expect(normalizeLeadPhone('0722.123.456')).toBe('0722123456')
    expect(normalizeLeadPhone('')).toBeNull()
    expect(isPlausibleRoPhone('0722123456')).toBe(true)
    expect(isPlausibleRoPhone('0211234567')).toBe(true)
    expect(isPlausibleRoPhone('12345')).toBe(false)
  })

  it('lowercases email without folding dots or plus tags', () => {
    expect(normalizeLeadEmail(' Ana.P+test@Example.RO ')).toBe('ana.p+test@example.ro')
    expect(normalizeLeadEmail('not-an-email')).toBeNull()
  })
})

describe('lead dedupe', () => {
  it('flags same contact + same property within 72h, earliest is original', () => {
    const result = assessLeadQuality([
      lead({ id: 'a' }),
      lead({ id: 'b', email: 'ANA@example.ro', phone: null, created_at: '2027-01-02T10:00:00Z' }),
      lead({ id: 'c', email: null, phone: '+40722123456', created_at: '2027-01-03T10:00:00Z' }),
    ])
    expect(result.get('a')?.duplicateOfId).toBeNull()
    expect(result.get('a')?.duplicateCount).toBe(2)
    expect(result.get('b')?.duplicateOfId).toBe('a')
    expect(result.get('c')?.duplicateOfId).toBe('a')
    expect(result.get('b')?.summary).toContain('Probabil duplicat')
  })

  it('same contact about another property is related, never duplicate', () => {
    const result = assessLeadQuality([
      lead({ id: 'a' }),
      lead({ id: 'b', property_id: 'p2', created_at: '2027-01-01T12:00:00Z' }),
    ])
    expect(result.get('b')?.duplicateOfId).toBeNull()
    expect(result.get('b')?.relatedCount).toBe(1)
    expect(result.get('b')?.summary).toBeNull()
  })

  it('a return after the window is a fresh enquiry, not a duplicate', () => {
    const result = assessLeadQuality([
      lead({ id: 'a' }),
      lead({ id: 'b', created_at: '2027-01-20T10:00:00Z' }),
    ])
    expect(result.get('b')?.duplicateOfId).toBeNull()
    expect(result.get('a')?.duplicateCount).toBe(0)
  })

  it('general enquiries (no property) dedupe against each other only', () => {
    const result = assessLeadQuality([
      lead({ id: 'a', property_id: null }),
      lead({ id: 'b', property_id: null, created_at: '2027-01-01T11:00:00Z' }),
      lead({ id: 'c', property_id: 'p9', created_at: '2027-01-01T12:00:00Z' }),
    ])
    expect(result.get('b')?.duplicateOfId).toBe('a')
    expect(result.get('c')?.duplicateOfId).toBeNull()
  })
})

describe('honest spam scoring', () => {
  it('clean lead scores zero with no summary', () => {
    const quality = assessLeadQuality([lead({})]).get('l1')
    expect(quality?.spamScore).toBe(0)
    expect(quality?.spamBand).toBe('low')
    expect(quality?.summary).toBeNull()
  })

  it('every point is a named Romanian signal; nothing auto-deletes', () => {
    const quality = assessLeadQuality([
      lead({ email: 'x@mailinator.com', phone: '123', name: 'http://spam.example' }),
    ]).get('l1')
    expect(quality?.spamScore).toBe(80)
    expect(quality?.spamBand).toBe('high')
    expect(quality?.signals.map((signal) => signal.key)).toEqual([
      'disposable_email', 'phone_shape', 'name_is_link',
    ])
    expect(quality?.summary).toContain('verifică manual')
  })

  it('velocity in 24h adds transparent points', () => {
    const leads = Array.from({ length: 5 }, (_, index) => lead({
      id: `v${index}`, property_id: `p${index}`,
      created_at: `2027-01-01T1${index}:00:00Z`,
    }))
    const quality = assessLeadQuality(leads).get('v0')
    expect(quality?.signals).toContainEqual(
      expect.objectContaining({ key: 'velocity', points: 40 }),
    )
    expect(quality?.spamBand).toBe('medium')
  })

  it('score is capped at 100', () => {
    const quality = assessLeadQuality([
      lead({
        email: 'x@yopmail.com', phone: '1', name: 'www.spam.example',
        message: 'a https://x.example b https://y.example',
        budget_min: 200000, budget_max: 100000,
      }),
    ]).get('l1')
    expect(quality?.spamScore).toBe(100)
  })
})
