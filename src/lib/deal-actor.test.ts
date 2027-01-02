import { expect, it } from 'vitest'
import { getAllowedDealOfferActions, getDealActor, type DealOffer, type DealRoom } from './transaction-workspace'

const room = { id: 'room', agent_id: 'assigned-agent', owner_id: 'owner', primary_client_id: 'client', deal_participants: [
  { profile_id: 'guest', participant_role: 'GUARANTOR' },
  { profile_id: 'participant-agent', participant_role: 'AGENT' },
] } as DealRoom
const offer = { id: 'offer', user_id: 'client', created_by: 'client', status: 'SUBMITTED', offer_kind: 'OFFER' } as DealOffer

it('does not grant offer response rights from an unrelated global staff role', () => {
  expect(getAllowedDealOfferActions(offer, 'AGENT', 'guest', room)).toEqual([])
  expect(getAllowedDealOfferActions(offer, 'OWNER', 'stranger', room)).toEqual([])
})
it('uses a room owner assignment even when the account default role is client', () => {
  expect(getAllowedDealOfferActions(offer, 'CLIENT', 'owner', room)).toEqual(['ACCEPTED', 'REJECTED', 'COUNTERED'])
})
it('keeps the primary client on the client side despite their account staff role', () => {
  expect(getAllowedDealOfferActions(offer, 'AGENT', 'client', room)).toEqual(['WITHDRAWN'])
  expect(getAllowedDealOfferActions({ ...offer, offer_kind: 'COUNTER_OFFER' }, 'AGENT', 'client', room)).toEqual(['ACCEPTED', 'REJECTED', 'COUNTERED'])
})
it('preserves explicit participant and administrator rights', () => {
  expect(getAllowedDealOfferActions(offer, 'CLIENT', 'participant-agent', room)).toEqual(['ACCEPTED', 'REJECTED', 'COUNTERED'])
  expect(getAllowedDealOfferActions(offer, 'ADMIN', 'administrator', room)).toEqual(['ACCEPTED', 'REJECTED', 'COUNTERED'])
})
it('matches server precedence when one person has several assignments', () => {
  const overlapping = { ...room, agent_id: 'same', owner_id: 'same', primary_client_id: 'same' }
  expect(getDealActor(overlapping, 'CLIENT', 'same')).toBe('AGENT')
  expect(getDealActor(overlapping, 'ADMIN', 'same')).toBe('ADMIN')
  expect(getDealActor({ ...overlapping, agent_id: 'another' }, 'CLIENT', 'same')).toBe('OWNER')
})

it('allows a client to withdraw their countered offer, without allowing new acceptance of it', () => {
  const countered = { ...offer, status: 'COUNTERED' }
  expect(getAllowedDealOfferActions(countered, 'CLIENT', 'client', room)).toEqual(['WITHDRAWN'])
  expect(getAllowedDealOfferActions(countered, 'OWNER', 'owner', room)).toEqual([])
  expect(getAllowedDealOfferActions({ ...countered, status: 'ACCEPTED' }, 'CLIENT', 'client', room)).toEqual([])
})

it('retains the server-supported counter action for an assigned agent', () => {
  expect(getAllowedDealOfferActions({ ...offer, offer_kind: 'COUNTER_OFFER' }, 'AGENT', 'assigned-agent', room)).toEqual(['ACCEPTED', 'REJECTED', 'COUNTERED'])
})
