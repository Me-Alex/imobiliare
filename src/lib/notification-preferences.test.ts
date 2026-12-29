import { describe, expect, it } from 'vitest'
import {
  isEmailOptedOut,
  isOptedOut,
  preferenceKeyForMatchKind,
} from './notification-preferences'

describe('preferenceKeyForMatchKind', () => {
  it('maps price drops to priceAlerts and new matches to newProperties', () => {
    expect(preferenceKeyForMatchKind('price_drop')).toBe('priceAlerts')
    expect(preferenceKeyForMatchKind('new_listing')).toBe('newProperties')
    expect(preferenceKeyForMatchKind('new_match')).toBe('newProperties')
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
