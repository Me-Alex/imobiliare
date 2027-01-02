import { describe, expect, it } from 'vitest'
import {
  canWithdraw,
  createCoolingOffPeriod,
  exerciseWithdrawal,
  getCoolingOffStatus,
} from './cooling-off'
import {
  getDefaultExpiryDate,
  getExpiryTargetStatus,
  isExpiryApproaching,
  shouldAutoExpire,
} from './expiration'
import { MockESignatureProvider } from './e-signature'
import type { Document } from './types'

describe('document lifecycle: cooling-off, expiration, and e-signature', () => {
  it('tracks 14-day EU consumer cooling-off period and withdrawal exercise', () => {
    const nowIso = new Date().toISOString()
    const period = createCoolingOffPeriod(nowIso)
    expect(canWithdraw(period)).toBe(true)
    expect(getCoolingOffStatus(period).label).toContain('14 zile')

    const withdrawn = exerciseWithdrawal(period, 'Clientul a renunțat la intermediere')
    expect(withdrawn).not.toBeNull()
    expect(withdrawn!.exercised).toBe(true)
    expect(canWithdraw(withdrawn!)).toBe(false)
    expect(getCoolingOffStatus(withdrawn!).label).toBe('Retragere exercitată')
  })

  it('computes 48h reservation offer expiry and auto-expiration targets', () => {
    const createdAt = '2026-08-01T10:00:00.000Z'
    const expiry = getDefaultExpiryDate('reservation_offer', createdAt)
    expect(expiry).toBe('2026-08-03T10:00:00.000Z')
    expect(getExpiryTargetStatus('CANCEL')).toBe('EXPIRED')
    expect(getExpiryTargetStatus('SUPERSEDE')).toBe('SUPERSEDED')
    expect(getExpiryTargetStatus('NOTIFY_ONLY')).toBeNull()

    const pastDoc = {
      id: 'doc-1',
      status: 'READY_TO_SIGN',
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
      expirationAction: 'CANCEL',
    } as unknown as Document
    expect(shouldAutoExpire(pastDoc)).toBe(true)

    const soonDoc = {
      id: 'doc-2',
      status: 'READY_TO_SIGN',
      expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1_000).toISOString(),
      expirationAction: 'CANCEL',
    } as unknown as Document
    expect(isExpiryApproaching(soonDoc)).toBe(true)
  })

  it('creates, inspects, and voids e-signature envelopes via ESignatureProvider', async () => {
    const provider = new MockESignatureProvider()
    const envelope = await provider.createEnvelope({
      document: { id: 'doc-99' } as unknown as Document,
      documentBytes: new Uint8Array([1, 2, 3]),
      signers: [{ id: 'u1', name: 'Ion Popescu', email: 'ion@exemplu.ro', role: 'CLIENT' }],
      signatureLevel: 'ADVANCED_OR_QUALIFIED',
    })

    expect(envelope.id).toMatch(/^env_mock_/)
    expect(await provider.getEnvelopeStatus(envelope.id)).toBe('created')
    const proof = await provider.getSignatureProof(envelope.id)
    expect(proof.providerRef).toContain(envelope.id)

    await provider.cancelEnvelope(envelope.id)
    expect(await provider.getEnvelopeStatus(envelope.id)).toBe('voided')
  })
})
