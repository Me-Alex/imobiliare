import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  QUIET_HOURS_COPY,
  bucharestHour,
  emailSuppressionDecision,
  fetchQuietHoursEnabled,
  isInQuietHours,
  isQuietHoursEnabled,
  suppressionRecord,
} from './quiet-hours'
import { emailFooterText } from './notifications'
import { ALERT_PREFERENCE_OPTIONS } from './saved-searches'

const root = path.join(__dirname, '..', '..')
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8')

// Winter (EET = UTC+2): 21:00Z = 23:00 Bucharest; 10:00Z = 12:00.
const NIGHT = new Date('2026-12-31T21:00:00Z')
const DAY = new Date('2026-12-31T10:00:00Z')
// Summer (EEST = UTC+3): 20:00Z = 23:00 Bucharest.
const SUMMER_NIGHT = new Date('2026-07-15T20:00:00Z')

describe('quiet hours window (Phase 96)', () => {
  it('uses Europe/Bucharest time, DST included', () => {
    expect(bucharestHour(NIGHT)).toBe(23)
    expect(bucharestHour(DAY)).toBe(12)
    expect(bucharestHour(SUMMER_NIGHT)).toBe(23)
    expect(isInQuietHours(NIGHT)).toBe(true)
    expect(isInQuietHours(SUMMER_NIGHT)).toBe(true)
    expect(isInQuietHours(DAY)).toBe(false)
  })
  it('boundaries: 22:00 in, 08:00 out (winter)', () => {
    expect(isInQuietHours(new Date('2026-12-31T20:00:00Z'))).toBe(true) // 22:00
    expect(isInQuietHours(new Date('2026-12-31T19:59:00Z'))).toBe(false) // 21:59
    expect(isInQuietHours(new Date('2026-12-31T06:00:00Z'))).toBe(false) // 08:00
    expect(isInQuietHours(new Date('2026-12-31T05:59:00Z'))).toBe(true) // 07:59
  })
  it('opt-in only: default and non-true values are off', () => {
    expect(isQuietHoursEnabled(undefined)).toBe(false)
    expect(isQuietHoursEnabled({})).toBe(false)
    expect(isQuietHoursEnabled({ quietHours: false })).toBe(false)
    expect(isQuietHoursEnabled({ quietHours: 'true' })).toBe(false)
    expect(isQuietHoursEnabled({ quietHours: true })).toBe(true)
  })
})

describe('emailSuppressionDecision priority', () => {
  const base = { emailOptedOut: false, quietHoursEnabled: true, emailConfigured: true, now: NIGHT }
  it('opt-out beats quiet hours beats not-configured', () => {
    expect(emailSuppressionDecision({ ...base, emailOptedOut: true })).toBe('skipped_opted_out')
    expect(emailSuppressionDecision(base)).toBe('skipped_quiet_hours')
    expect(emailSuppressionDecision({ ...base, now: DAY, emailConfigured: false })).toBe('skipped_not_configured')
    expect(emailSuppressionDecision({ ...base, now: DAY })).toBe('send')
    expect(emailSuppressionDecision({ ...base, quietHoursEnabled: false })).toBe('send')
  })
  it('records honest statuses; quiet hours is skipped, not deferred', () => {
    expect(suppressionRecord('skipped_quiet_hours').emailStatus).toBe('SKIPPED_QUIET_HOURS')
    expect(suppressionRecord('send')).toEqual({ emailStatus: 'PENDING', emailError: null })
    expect(QUIET_HOURS_COPY.description).toContain('omis, nu amânat')
    expect(QUIET_HOURS_COPY.descriptionEn).toContain('skipped, not delayed')
  })
})

describe('fetchQuietHoursEnabled grace', () => {
  it('pre-migration RPC failure means off (prior behaviour)', async () => {
    const failing = { rpc: async () => ({ data: null, error: { message: 'function does not exist' } }) }
    expect(await fetchQuietHoursEnabled(failing, 'a@b.ro')).toBe(false)
    const throwing = { rpc: async () => { throw new Error('down') } }
    expect(await fetchQuietHoursEnabled(throwing, 'a@b.ro')).toBe(false)
    const on = { rpc: async () => ({ data: true, error: null }) }
    expect(await fetchQuietHoursEnabled(on, 'A@B.ro')).toBe(true)
  })
})

describe('sender wiring guards (per sender logic)', () => {
  it('all five preference-governed senders use the shared decision', () => {
    const runner = read('src/lib/alert-runner.ts')
    // price alerts (RPC) + saved searches (service-role prefs)
    expect(runner).toContain('fetchQuietHoursEnabled(supabase, match.alert.email)')
    expect(runner).toContain('isQuietHoursEnabled(prefsByUser.get(match.search.userId))')
    expect(runner.match(/emailSuppressionDecision\(/g)).toHaveLength(2)
    for (const route of [
      'src/app/api/viewings/notify/route.ts',
      'src/app/api/deals/messages/notify/route.ts',
      'src/app/api/deals/offers/notify/route.ts',
    ]) {
      const src = read(route)
      expect(src, route).toContain('emailSuppressionDecision({')
      expect(src, route).toContain('fetchQuietHoursEnabled(account.client,')
      expect(src, route).toContain('quietHoursSkipped')
    }
  })
  it('digest stays exempt (user-requested) and says so', () => {
    const digest = read('src/app/api/notifications/digest/route.ts')
    expect(digest).not.toContain('quiet')
    expect(QUIET_HOURS_COPY.description).toContain('cerut manual')
  })
  it('profile UI exposes the toggle wired to the stored key', () => {
    const profil = read('src/views/profil-page.tsx')
    expect(profil).toContain('profile-quiet-hours')
    expect(profil).toContain('quietHours: checked')
  })
})

describe('unsubscribe honoured + cadence honesty', () => {
  it('every notify() email carries the manage-preferences footer', () => {
    expect(emailFooterText('https://example.ro/')).toContain('https://example.ro/cont/profil')
    expect(emailFooterText(undefined)).not.toContain('http')
    const notifications = read('src/lib/notifications.ts')
    expect(notifications).toContain('bodyWithFooter')
    expect(notifications).toContain('emailFooterText(process.env.NEXT_PUBLIC_SITE_URL)')
  })
  it('no daily/weekly cadence is promised anywhere in alert options', () => {
    expect(ALERT_PREFERENCE_OPTIONS.map((o) => o.value)).toEqual(['runner', 'visit-only'])
    for (const option of ALERT_PREFERENCE_OPTIONS) {
      expect(option.label.toLowerCase()).not.toMatch(/zilnic|săptămânal|daily|weekly/)
    }
    expect(ALERT_PREFERENCE_OPTIONS[0]!.description).toContain('fără cadență garantată')
  })
  it('newsletter has no sender to unsubscribe from (subscribe + admin removal only)', () => {
    const route = read('src/app/api/newsletter/route.ts')
    expect(route).not.toContain('notify(')
    expect(route).not.toContain('resend')
  })
})
