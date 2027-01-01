import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isConversionSchemaMissingError, offerConversion } from './offer-conversion'
import type { DealRoom } from './transaction-workspace-core'

const room = (over: Partial<DealRoom>): DealRoom => ({
  id: 'room1', property_id: 'p1', title: 'Tranzacție', stage: 'CONTRACT',
  status: 'ACTIVE', created_at: '2027-01-01T00:00:00Z',
  updated_at: '2027-01-02T00:00:00Z',
  primary_client_id: 'client1', owner_id: 'owner1', agent_id: 'agent1',
  deal_participants: [
    { profile_id: 'client1', participant_role: 'CLIENT' },
    { profile_id: 'owner1', participant_role: 'OWNER' },
    { profile_id: 'agent1', participant_role: 'AGENT' },
  ] as DealRoom['deal_participants'],
  property_offers: [{
    id: 'offer1', offer_kind: 'OFFER', offer_price: 120000,
    list_price: 125000, currency: 'EUR', status: 'ACCEPTED',
    deposit_amount: 10000, financing_type: 'MORTGAGE',
    closing_target_date: '2027-03-01', conditions: 'Credit aprobat',
    created_at: '2027-01-01T00:00:00Z',
  }],
  ...over,
})

describe('offer-to-deal conversion summary', () => {
  it('no accepted offer means no conversion', () => {
    expect(offerConversion(room({ property_offers: [] }))).toBeNull()
  })

  it('pre-migration terms are derived from the offer and labelled', () => {
    const conversion = offerConversion(room({}))
    expect(conversion?.snapshotted).toBe(false)
    expect(conversion?.price).toBe(120000)
    expect(conversion?.depositAmount).toBe(10000)
    expect(conversion?.financingLabel).toContain('Credit ipotecar')
    expect(conversion?.summary).toContain('derivați din ofertă')
    expect(conversion?.parties).toEqual(['Client', 'Proprietar', 'Agent'])
    expect(conversion?.missingParties).toEqual([])
  })

  it('snapshot wins over later offer-row values', () => {
    const conversion = offerConversion(room({
      accepted_offer_id: 'offer1', agreed_price: 118000,
      agreed_currency: 'EUR', agreed_deposit_amount: null,
      agreement_recorded_at: '2027-01-02T10:00:00Z',
    }))
    expect(conversion?.snapshotted).toBe(true)
    expect(conversion?.price).toBe(118000)
    expect(conversion?.depositAmount).toBeNull()
    expect(conversion?.summary).toContain('înregistrată în dosar')
  })

  it('missing parties are named, never assumed present', () => {
    const conversion = offerConversion(room({
      owner_id: null,
      deal_participants: [
        { profile_id: 'client1', participant_role: 'CLIENT' },
      ] as DealRoom['deal_participants'],
    }))
    expect(conversion?.missingParties).toContain('Proprietar (necompletat în dosar)')
    expect(conversion?.missingParties).toContain('Agent (nu este participant în dosar)')
  })

  it('schema-missing detection is column-specific', () => {
    expect(isConversionSchemaMissingError({
      code: 'PGRST204', message: "Could not find the 'agreed_price' column",
    })).toBe(true)
    expect(isConversionSchemaMissingError({
      code: 'PGRST204', message: "Could not find the 'other' column",
    })).toBe(false)
  })

  it('migration is idempotent, unique and creates orphan rooms', () => {
    const sql = readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20270101040000_offer_deal_conversion.sql'),
      'utf8',
    )
    expect(sql).toContain('add column if not exists accepted_offer_id')
    expect(sql).toContain('create unique index if not exists deal_rooms_accepted_offer_unique_idx')
    expect(sql).toContain('v_created_room')
    expect(sql).toContain('on conflict (deal_id, document_type) do nothing')
    expect(sql).toContain('OFFER_ACCEPTED')
    // Expiry guard from Phase 25 must survive the replacement.
    expect(sql).toContain('Oferta a expirat')
  })
})
