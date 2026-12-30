import { describe, expect, it } from 'vitest'
import {
  NOTIFICATION_PREFERENCE_ROWS,
  applyPreferenceChange,
  emailPreferenceKey,
  fetchNotificationLocale,
  isEmailColumnOptedOut,
  isEmailOptedOut,
  isOptedOut,
  preferenceKeyForMatchKind,
  preferenceKeyForNotificationKind,
  resolvePreferenceMatrix,
} from './notification-preferences'

describe('preferenceKeyForMatchKind', () => {
  it('maps price drops to priceAlerts and new matches to newProperties', () => {
    expect(preferenceKeyForMatchKind('price_drop')).toBe('priceAlerts')
    expect(preferenceKeyForMatchKind('new_listing')).toBe('newProperties')
    expect(preferenceKeyForMatchKind('new_match')).toBe('newProperties')
  })
  it('saved-search kinds have their own toggle (Phase 37)', () => {
    expect(preferenceKeyForMatchKind('saved_search_new')).toBe('savedSearchAlerts')
    // Previously misrouted to newProperties.
    expect(preferenceKeyForMatchKind('saved_search_price_drop')).toBe('savedSearchAlerts')
  })
})

describe('preferenceKeyForNotificationKind', () => {
  it('every sender kind maps to a toggle; unknowns map to none', () => {
    expect(preferenceKeyForNotificationKind('viewing_request')).toBe('viewingUpdates')
    expect(preferenceKeyForNotificationKind('deal_message')).toBe('dealMessages')
    expect(preferenceKeyForNotificationKind('deal_offer')).toBe('dealOffers')
    expect(preferenceKeyForNotificationKind('weekly_digest')).toBe('weeklyDigest')
    expect(preferenceKeyForNotificationKind('document_signed')).toBeNull()
  })
  it('matrix rows cover exactly the toggles with verified senders', () => {
    expect(NOTIFICATION_PREFERENCE_ROWS.map((row) => row.key)).toEqual([
      'priceAlerts',
      'newProperties',
      'savedSearchAlerts',
      'viewingUpdates',
      'dealMessages',
      'dealOffers',
      'weeklyDigest',
    ])
    // Digest is the email itself: no email column.
    expect(
      NOTIFICATION_PREFERENCE_ROWS.find((row) => row.key === 'weeklyDigest')
        ?.emailColumn,
    ).toBe(false)
    // Deal toggles need the whitelist migration; stated, not hidden.
    expect(
      NOTIFICATION_PREFERENCE_ROWS.filter((row) => row.requiresMigration).map(
        (row) => row.key,
      ),
    ).toEqual(['dealMessages', 'dealOffers'])
  })
})

describe('isOptedOut', () => {
  it('defaults to opted in', () => {
    expect(isOptedOut(null, 'priceAlerts')).toBe(false)
    expect(isOptedOut({}, 'priceAlerts')).toBe(false)
    expect(isOptedOut({ priceAlerts: true }, 'priceAlerts')).toBe(false)
    expect(isOptedOut('junk', 'priceAlerts')).toBe(false)
  })
  it('only explicit false opts out', () => {
    expect(isOptedOut({ priceAlerts: false }, 'priceAlerts')).toBe(true)
    expect(isOptedOut({ priceAlerts: false }, 'newProperties')).toBe(false)
  })
})

describe('isEmailOptedOut', () => {
  it('returns RPC verdict', async () => {
    const client = { rpc: async () => ({ data: true, error: null }) }
    await expect(isEmailOptedOut(client, 'A@B.ro', 'priceAlerts')).resolves.toBe(true)
  })
  it('grace: RPC error or throw means not opted out', async () => {
    const errClient = {
      rpc: async () => ({ data: null, error: { message: 'function missing' } }),
    }
    await expect(isEmailOptedOut(errClient, 'a@b.ro', 'priceAlerts')).resolves.toBe(false)
    const throwClient = {
      rpc: async () => {
        throw new Error('down')
      },
    }
    await expect(isEmailOptedOut(throwClient, 'a@b.ro', 'priceAlerts')).resolves.toBe(false)
  })
})

describe('saved-search legacy fallback', () => {
  it('absent savedSearchAlerts inherits a newProperties opt-out', () => {
    expect(isOptedOut({ newProperties: false }, 'savedSearchAlerts')).toBe(true)
    expect(isOptedOut({ newProperties: true }, 'savedSearchAlerts')).toBe(false)
    expect(isOptedOut({}, 'savedSearchAlerts')).toBe(false)
  })
  it('explicit savedSearchAlerts wins either way', () => {
    expect(
      isOptedOut({ newProperties: false, savedSearchAlerts: true }, 'savedSearchAlerts'),
    ).toBe(false)
    expect(
      isOptedOut({ newProperties: true, savedSearchAlerts: false }, 'savedSearchAlerts'),
    ).toBe(true)
  })
})

describe('email column', () => {
  it('email off only via category off or explicit email toggle', () => {
    expect(isEmailColumnOptedOut({}, 'dealMessages')).toBe(false)
    expect(isEmailColumnOptedOut({ dealMessagesEmail: false }, 'dealMessages')).toBe(true)
    expect(isEmailColumnOptedOut({ dealMessages: false }, 'dealMessages')).toBe(true)
    expect(
      isEmailColumnOptedOut({ dealMessages: false, dealMessagesEmail: true }, 'dealMessages'),
    ).toBe(true)
    expect(emailPreferenceKey('dealOffers')).toBe('dealOffersEmail')
  })
  it('resolve + apply round-trip, email choice survives category toggle', () => {
    const off = applyPreferenceChange({}, 'priceAlerts', { emailEnabled: false })
    expect(off).toEqual({ priceAlerts: true, priceAlertsEmail: false })
    const categoryOff = applyPreferenceChange(off, 'priceAlerts', { enabled: false })
    expect(categoryOff).toEqual({ priceAlerts: false, priceAlertsEmail: false })
    const backOn = applyPreferenceChange(categoryOff, 'priceAlerts', { enabled: true })
    // Re-enabling the category does not silently re-enable email.
    expect(backOn).toEqual({ priceAlerts: true, priceAlertsEmail: false })
    const resolved = resolvePreferenceMatrix(backOn)
    expect(resolved.find((row) => row.key === 'priceAlerts')).toEqual({
      key: 'priceAlerts',
      enabled: true,
      emailEnabled: false,
    })
    expect(resolved.find((row) => row.key === 'weeklyDigest')?.emailEnabled).toBeNull()
  })
  it('applying a saved-search change writes explicit keys (ends legacy)', () => {
    const next = applyPreferenceChange({ newProperties: false }, 'savedSearchAlerts', {
      enabled: true,
    })
    expect(next.savedSearchAlerts).toBe(true)
    expect(isOptedOut(next, 'savedSearchAlerts')).toBe(false)
  })
})

describe('english preference rows + locale RPC (Phase 38)', () => {
  it('every row has a non-empty, actually-english label and description', () => {
    for (const row of NOTIFICATION_PREFERENCE_ROWS) {
      expect(row.labelEn.trim(), row.key).not.toBe('')
      expect(row.descriptionEn.trim(), row.key).not.toBe('')
      expect(row.labelEn, row.key).not.toBe(row.label)
      expect(row.descriptionEn, row.key).not.toBe(row.description)
    }
  })

  it('fetchNotificationLocale: en only on explicit stored en', async () => {
    const client = (data: unknown, error: { message: string } | null = null) => ({
      rpc: async () => ({ data, error }),
    })
    expect(await fetchNotificationLocale(client('en'), 'a@b.ro')).toBe('en')
    expect(await fetchNotificationLocale(client('ro'), 'a@b.ro')).toBe('ro')
    expect(await fetchNotificationLocale(client(null), 'a@b.ro')).toBe('ro')
    expect(await fetchNotificationLocale(client('fr'), 'a@b.ro')).toBe('ro')
  })

  it('fetchNotificationLocale grace: missing RPC means romanian', async () => {
    const missing = {
      rpc: async () => ({
        data: null,
        error: { message: 'function notification_locale does not exist' },
      }),
    }
    expect(await fetchNotificationLocale(missing, 'a@b.ro')).toBe('ro')
    const throwing = {
      rpc: async () => {
        throw new Error('network')
      },
    }
    expect(await fetchNotificationLocale(throwing, 'a@b.ro')).toBe('ro')
  })
})
