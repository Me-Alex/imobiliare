import { describe, expect, it } from 'vitest'
import {
  LEAD_SLA_DEFAULT_MINUTES,
  firstResponseMs,
  isLeadSlaSchemaMissingError,
  leadResponseState,
  leadSlaMinutesFromSetting,
  leadSlaStats,
  respondedWithinTarget,
  validateLeadSlaMinutes,
  type LeadSlaRow,
} from './lead-sla'

const NOW = new Date('2026-12-28T12:00:00Z')

function lead(overrides: Partial<LeadSlaRow> = {}): LeadSlaRow {
  return {
    status: 'NEW',
    created_at: '2026-12-28T11:00:00Z',
    first_response_at: null,
    response_due_at: '2026-12-28T11:30:00Z',
    ...overrides,
  }
}

describe('validateLeadSlaMinutes', () => {
  it('accepts bounded integers and numeric strings', () => {
    expect(validateLeadSlaMinutes(30)).toBe(30)
    expect(validateLeadSlaMinutes('45')).toBe(45)
    expect(validateLeadSlaMinutes(5)).toBe(5)
    expect(validateLeadSlaMinutes(1440)).toBe(1440)
  })

  it('rejects out-of-bounds, fractional and non-numeric values', () => {
    expect(validateLeadSlaMinutes(4)).toBeNull()
    expect(validateLeadSlaMinutes(1441)).toBeNull()
    expect(validateLeadSlaMinutes(30.5)).toBeNull()
    expect(validateLeadSlaMinutes('abc')).toBeNull()
    expect(validateLeadSlaMinutes(null)).toBeNull()
    expect(validateLeadSlaMinutes(undefined)).toBeNull()
  })
})

describe('leadSlaMinutesFromSetting', () => {
  it('reads the stored JSON number', () => {
    expect(leadSlaMinutesFromSetting({ key: 'lead_response_target_minutes', value: 60 })).toBe(60)
  })

  it('falls back to the default for missing, wrong-key or invalid rows', () => {
    expect(leadSlaMinutesFromSetting(null)).toBe(LEAD_SLA_DEFAULT_MINUTES)
    expect(leadSlaMinutesFromSetting({ key: 'other', value: 60 })).toBe(LEAD_SLA_DEFAULT_MINUTES)
    expect(leadSlaMinutesFromSetting({ key: 'lead_response_target_minutes', value: 99999 })).toBe(LEAD_SLA_DEFAULT_MINUTES)
    expect(leadSlaMinutesFromSetting({ key: 'lead_response_target_minutes', value: 'soon' })).toBe(LEAD_SLA_DEFAULT_MINUTES)
  })
})

describe('leadResponseState', () => {
  it('classifies awaiting, responded, unrecorded and terminal', () => {
    expect(leadResponseState(lead())).toBe('awaiting')
    expect(leadResponseState(lead({ first_response_at: '2026-12-28T11:10:00Z' }))).toBe('responded')
    // Worked before recording existed: not awaiting, not a timing sample.
    expect(leadResponseState(lead({ status: 'QUALIFIED' }))).toBe('unrecorded')
    expect(leadResponseState(lead({ status: 'LOST' }))).toBe('terminal')
    // A recorded response wins even if the lead later closed.
    expect(leadResponseState(lead({ status: 'WON', first_response_at: '2026-12-28T11:10:00Z' }))).toBe('responded')
  })
})

describe('firstResponseMs / respondedWithinTarget', () => {
  it('measures from creation and judges against the stored target', () => {
    const onTime = lead({ status: 'QUALIFIED', first_response_at: '2026-12-28T11:20:00Z' })
    expect(firstResponseMs(onTime)).toBe(20 * 60 * 1000)
    expect(respondedWithinTarget(onTime)).toBe(true)

    const late = lead({ status: 'QUALIFIED', first_response_at: '2026-12-28T11:45:00Z' })
    expect(respondedWithinTarget(late)).toBe(false)
  })

  it('returns null instead of guessing when timestamps are missing', () => {
    expect(firstResponseMs(lead())).toBeNull()
    expect(respondedWithinTarget(lead({ first_response_at: '2026-12-28T11:10:00Z', response_due_at: null }))).toBeNull()
  })
})

describe('leadSlaStats', () => {
  it('computes median, p90 and within-target share from recorded responses only', () => {
    const leads = [
      lead({ status: 'QUALIFIED', first_response_at: '2026-12-28T11:10:00Z' }), // 10 min, on time
      lead({ status: 'QUALIFIED', first_response_at: '2026-12-28T11:20:00Z' }), // 20 min, on time
      lead({ status: 'QUALIFIED', first_response_at: '2026-12-28T12:00:00Z' }), // 60 min, late
      lead({ status: 'VIEWING' }), // unrecorded, excluded from timing
      lead(), // awaiting, overdue (due 11:30, now 12:00)
      // Outside the 30-day window: excluded from timing, still overdue now.
      lead({ created_at: '2026-10-01T11:00:00Z', response_due_at: '2026-10-01T11:30:00Z' }),
    ]
    const stats = leadSlaStats(leads, NOW)
    expect(stats.leadsInWindow).toBe(5)
    expect(stats.responded).toBe(3)
    expect(stats.unrecorded).toBe(1)
    expect(stats.medianResponseMs).toBe(20 * 60 * 1000)
    expect(stats.p90ResponseMs).toBe(60 * 60 * 1000)
    expect(stats.withinTargetSample).toBe(3)
    expect(stats.withinTargetShare).toBeCloseTo(2 / 3)
    expect(stats.awaiting).toBe(2)
    expect(stats.overdueNow).toBe(2)
  })

  it('reports honest nulls when nothing has been recorded yet', () => {
    const stats = leadSlaStats([lead({ status: 'QUALIFIED' })], NOW)
    expect(stats.responded).toBe(0)
    expect(stats.medianResponseMs).toBeNull()
    expect(stats.p90ResponseMs).toBeNull()
    expect(stats.withinTargetShare).toBeNull()
  })
})

describe('isLeadSlaSchemaMissingError', () => {
  it('detects missing table/RPC by code and message', () => {
    expect(isLeadSlaSchemaMissingError({ code: '42P01', message: 'relation "public.platform_settings" does not exist' })).toBe(true)
    expect(isLeadSlaSchemaMissingError({ code: 'PGRST202', message: 'Could not find the function public.mark_lead_responded' })).toBe(true)
    expect(isLeadSlaSchemaMissingError({ message: 'Could not find the table public.platform_settings in the schema cache' })).toBe(true)
  })

  it('does not swallow unrelated errors', () => {
    expect(isLeadSlaSchemaMissingError(null)).toBe(false)
    expect(isLeadSlaSchemaMissingError({ code: '42501', message: 'permission denied for table platform_settings' })).toBe(false)
    expect(isLeadSlaSchemaMissingError({ message: 'network timeout' })).toBe(false)
  })
})
