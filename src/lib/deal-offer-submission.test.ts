import { beforeEach, expect, it, vi } from 'vitest'
import { submitDealOffer, type DealRoom } from './transaction-workspace'

const mocks = vi.hoisted(() => ({ insert: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ insert: mocks.insert }), rpc: mocks.rpc } }))
const input = () => ({
  room: { id: 'deal', property_id: 'property', primary_client_id: 'client', title: 'Proprietate', property_offers: [{ id: 'parent', user_id: 'client', status: 'SUBMITTED' }], deal_participants: [
    { profile_id: 'client', profiles: { full_name: 'Client QA', email: 'client@example.test' } },
    { profile_id: 'agent', profiles: { full_name: 'Agent QA', email: 'agent@example.test' } },
  ] } as DealRoom,
  userId: 'agent', userName: 'Agent QA', userEmail: 'agent@example.test', amount: 120000, kind: 'COUNTER_OFFER' as const, parentOfferId: 'parent', actor: 'AGENT',
})
beforeEach(() => { vi.clearAllMocks(); mocks.insert.mockResolvedValue({ error: null }); mocks.rpc.mockResolvedValue({ error: null }) })

it('stores the transaction client separately from the counteroffer author', async () => {
  expect(await submitDealOffer(input())).toEqual({ parentTransitionPending: false, termsRecorded: true })
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: 'client', created_by: 'agent', client_name: 'Client QA', client_email: 'client@example.test' }))
  expect(mocks.rpc).toHaveBeenCalledTimes(1)
})
it('never labels an already inserted offer as unsaved after parent transition failure', async () => {
  mocks.rpc.mockResolvedValue({ error: { message: 'Parent no longer actionable' } })
  expect(await submitDealOffer(input())).toEqual({ parentTransitionPending: true, termsRecorded: true })
  expect(mocks.insert).toHaveBeenCalledTimes(1)
  expect(mocks.rpc).toHaveBeenCalledTimes(1)
})
it('surfaces an insert failure and never transitions the parent afterward', async () => {
  mocks.insert.mockResolvedValue({ error: { message: 'Insert rejected' } })
  await expect(submitDealOffer(input())).rejects.toEqual({ message: 'Insert rejected' })
  expect(mocks.rpc).not.toHaveBeenCalled()
})
it('does not substitute staff identity when the client profile is unavailable', async () => {
  const request = input()
  request.room.deal_participants = []
  await submitDealOffer(request)
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: 'client', client_name: 'Clientul tranzacției', client_email: null }))
})
it('requires a client for a staff counteroffer', async () => {
  const request = input()
  request.room.primary_client_id = null
  const offer = request.room.property_offers?.[0]
  if (!offer) throw new Error('Fixture must include an offer')
  offer.user_id = null
  await expect(submitDealOffer(request)).rejects.toThrow('clientul tranzacției')
  expect(mocks.insert).not.toHaveBeenCalled()
})

it('preserves the known parent client when the room has no primary client', async () => {
  const request = input()
  request.room.primary_client_id = null
  await submitDealOffer(request)
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: 'client', client_name: 'Client QA', created_by: 'agent' }))
})
it('does not retry a parent transition that already happened', async () => {
  const request = input()
  const offer = request.room.property_offers?.[0]
  if (!offer) throw new Error('Fixture must include an offer')
  offer.status = 'COUNTERED'
  expect(await submitDealOffer(request)).toEqual({ parentTransitionPending: false, termsRecorded: true })
  expect(mocks.insert).toHaveBeenCalledTimes(1)
  expect(mocks.rpc).not.toHaveBeenCalled()
})
it('requires the selected parent to belong to the loaded room', async () => {
  await expect(submitDealOffer({ ...input(), parentOfferId: 'different-room-offer' })).rejects.toThrow('Oferta anterioară')
  expect(mocks.insert).not.toHaveBeenCalled()
})

it('keeps the parent offer currency and matching reference price when the listing currency differs', async () => {
  const request = input()
  request.room.properties = { id: 'property', title: 'Proprietate', price: 150000, currency: 'EUR' }
  const offer = request.room.property_offers?.[0]
  if (!offer) throw new Error('Fixture must include an offer')
  Object.assign(offer, { currency: 'USD', list_price: 170000 })
  await submitDealOffer(request)
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ currency: 'USD', list_price: 170000, offer_price: 120000 }))
})
it('never substitutes a price from a different currency when the parent reference is missing', async () => {
  const request = input()
  request.room.properties = { id: 'property', title: 'Proprietate', price: 150000, currency: 'EUR' }
  const offer = request.room.property_offers?.[0]
  if (!offer) throw new Error('Fixture must include an offer')
  offer.currency = 'USD'
  await expect(submitDealOffer(request)).rejects.toThrow('Prețul de referință')
  expect(mocks.insert).not.toHaveBeenCalled()
})
it('uses a client author fallback for their first offer and skips parent transition', async () => {
  const request = input()
  request.room.primary_client_id = null
  request.room.deal_participants = []
  expect(await submitDealOffer({ ...request, userId: 'client', userName: 'Client QA', userEmail: 'client@example.test', kind: 'OFFER', actor: 'CLIENT', parentOfferId: null })).toEqual({ parentTransitionPending: false, termsRecorded: true })
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: 'client', created_by: 'client', client_name: 'Client QA', client_email: 'client@example.test' }))
  expect(mocks.rpc).not.toHaveBeenCalled()
})

const terms = () => ({
  expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
  depositAmount: 10000, financingType: 'MIXED' as const,
  closingTargetDate: null, conditions: 'Sub rezerva aprobării creditului.',
})

it('records structured terms and expiry on submission', async () => {
  const request = { ...input(), terms: terms() }
  expect(await submitDealOffer(request)).toEqual({ parentTransitionPending: false, termsRecorded: true })
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({
    expires_at: request.terms.expiresAt, deposit_amount: 10000,
    financing_type: 'MIXED', closing_target_date: null,
    conditions: 'Sub rezerva aprobării creditului.',
  }))
})

it('rejects invalid terms before inserting anything', async () => {
  await expect(submitDealOffer({ ...input(), terms: { ...terms(), depositAmount: 999999 } }))
    .rejects.toThrow('Avansul')
  await expect(submitDealOffer({ ...input(), terms: { ...terms(), expiresAt: '2020-01-01T00:00:00Z' } }))
    .rejects.toThrow('viitor')
  expect(mocks.insert).not.toHaveBeenCalled()
})

it('pre-migration: retries without terms columns, folds terms into the note, keeps expiry', async () => {
  mocks.insert
    .mockResolvedValueOnce({ error: { code: 'PGRST204', message: "Could not find the 'deposit_amount' column of 'property_offers'" } })
    .mockResolvedValueOnce({ error: null })
  const request = { ...input(), terms: terms(), notes: 'Mesaj pentru proprietar.' }
  expect(await submitDealOffer(request)).toEqual({ parentTransitionPending: false, termsRecorded: false })
  expect(mocks.insert).toHaveBeenCalledTimes(2)
  const retry = mocks.insert.mock.calls[1]?.[0] as Record<string, unknown>
  expect(retry).not.toHaveProperty('deposit_amount')
  expect(retry.expires_at).toBe(request.terms.expiresAt)
  expect(String(retry.notes)).toContain('Mesaj pentru proprietar.')
  expect(String(retry.notes)).toContain('Avans propus: 10000 EUR')
  expect(String(retry.notes)).toContain('Condiții: Sub rezerva aprobării creditului.')
})

it('does not mark an expired parent as countered', async () => {
  const request = input()
  const offer = request.room.property_offers?.[0]
  if (!offer) throw new Error('Fixture must include an offer')
  offer.expires_at = '2020-01-01T00:00:00Z'
  expect(await submitDealOffer({ ...request, terms: terms() }))
    .toEqual({ parentTransitionPending: false, termsRecorded: true })
  expect(mocks.insert).toHaveBeenCalledTimes(1)
  expect(mocks.rpc).not.toHaveBeenCalled()
})
