import { describe, expect, it } from 'vitest'
import {
  InternalSigningProvider,
  SigningUnavailableError,
  UnconfiguredExternalProvider,
  canSatisfyRequirement,
  canTransitionEnvelope,
  envelopeStatusFromSigners,
  getSignatureProvider,
  resolveSigningConfig,
  verifySigningWebhook,
} from './e-signature'

describe('resolveSigningConfig', () => {
  it('defaults to internal when unset or explicit', () => {
    expect(resolveSigningConfig({})).toEqual({ state: 'internal' })
    expect(resolveSigningConfig({ SIGNING_PROVIDER: 'internal' })).toEqual({
      state: 'internal',
    })
  })

  it('external without full config is unavailable, listing what is missing', () => {
    const config = resolveSigningConfig({ SIGNING_PROVIDER: 'external' })
    expect(config.state).toBe('unavailable')
    if (config.state === 'unavailable') {
      expect(config.missing).toEqual([
        'SIGNING_PROVIDER_NAME',
        'SIGNING_API_KEY',
        'SIGNING_WEBHOOK_SECRET',
      ])
    }
  })

  it('external fully configured resolves with provider name', () => {
    expect(
      resolveSigningConfig({
        SIGNING_PROVIDER: 'external',
        SIGNING_PROVIDER_NAME: 'vendor-x',
        SIGNING_API_KEY: 'k',
        SIGNING_WEBHOOK_SECRET: 's',
      }),
    ).toEqual({ state: 'external', providerName: 'vendor-x' })
  })

  it('unknown provider value fails closed, never internal', () => {
    const config = resolveSigningConfig({ SIGNING_PROVIDER: 'docusign' })
    expect(config.state).toBe('unavailable')
  })
})

describe('canSatisfyRequirement', () => {
  it('internal only satisfies SIMPLE', () => {
    const internal = resolveSigningConfig({})
    expect(canSatisfyRequirement(internal, 'SIMPLE')).toBe(true)
    expect(canSatisfyRequirement(internal, 'ADVANCED_OR_QUALIFIED')).toBe(false)
    expect(canSatisfyRequirement(internal, 'QUALIFIED')).toBe(false)
  })

  it('unavailable satisfies nothing', () => {
    const unavailable = resolveSigningConfig({ SIGNING_PROVIDER: 'external' })
    expect(canSatisfyRequirement(unavailable, 'SIMPLE')).toBe(false)
  })
})

describe('providers', () => {
  it('internal refuses non-SIMPLE envelopes', async () => {
    const provider = new InternalSigningProvider()
    await expect(
      provider.createEnvelope({
        document: { id: 'doc-1' } as never,
        documentBytes: new Uint8Array(),
        signers: [],
        signatureLevel: 'QUALIFIED',
      }),
    ).rejects.toBeInstanceOf(SigningUnavailableError)
  })

  it('internal envelope is in-app (no signing URL, SIMPLE)', async () => {
    const provider = new InternalSigningProvider()
    const envelope = await provider.createEnvelope({
      document: { id: 'doc-1' } as never,
      documentBytes: new Uint8Array(),
      signers: [],
      signatureLevel: 'SIMPLE',
    })
    expect(envelope.provider).toBe('internal')
    expect(envelope.signingUrl).toBeNull()
    expect(provider.maxLevel).toBe('SIMPLE')
  })

  it('external placeholder never simulates signing', async () => {
    const provider = new UnconfiguredExternalProvider('vendor-x')
    await expect(provider.getEnvelopeStatus('env-1')).rejects.toBeInstanceOf(
      SigningUnavailableError,
    )
  })

  it('getSignatureProvider throws when unavailable', () => {
    expect(() =>
      getSignatureProvider({ SIGNING_PROVIDER: 'external' }),
    ).toThrow(SigningUnavailableError)
  })
})

describe('envelope state machine', () => {
  it('derives status from signer rows', () => {
    expect(envelopeStatusFromSigners([])).toBe('created')
    expect(
      envelopeStatusFromSigners([{ status: 'PENDING', required: true }]),
    ).toBe('created')
    expect(
      envelopeStatusFromSigners([
        { status: 'SIGNED', required: true },
        { status: 'PENDING', required: true },
      ]),
    ).toBe('in_progress')
    expect(
      envelopeStatusFromSigners([
        { status: 'SIGNED', required: true },
        { status: 'PENDING', required: false },
      ]),
    ).toBe('completed')
    expect(
      envelopeStatusFromSigners([
        { status: 'SIGNED', required: true },
        { status: 'DECLINED', required: true },
      ]),
    ).toBe('declined')
  })

  it('expiry only before completion', () => {
    const past = new Date(Date.now() - 1000).toISOString()
    expect(
      envelopeStatusFromSigners([{ status: 'PENDING', required: true }], {
        expiresAt: past,
      }),
    ).toBe('expired')
    expect(
      envelopeStatusFromSigners([{ status: 'SIGNED', required: true }], {
        expiresAt: past,
      }),
    ).toBe('completed')
  })

  it('terminal states never transition', () => {
    expect(canTransitionEnvelope('completed', 'in_progress')).toBe(false)
    expect(canTransitionEnvelope('declined', 'completed')).toBe(false)
    expect(canTransitionEnvelope('created', 'sent')).toBe(true)
    expect(canTransitionEnvelope('sent', 'created')).toBe(false)
    expect(canTransitionEnvelope('in_progress', 'completed')).toBe(true)
    expect(canTransitionEnvelope('created', 'voided')).toBe(true)
  })
})

describe('verifySigningWebhook (fail-closed)', () => {
  const body = '{"event":"signed"}'
  const now = new Date('2026-12-29T00:00:00Z')
  const timestamp = String(Math.floor(now.getTime() / 1000))

  async function sign(secret: string, payload: string): Promise<string> {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    )
    const sig = await crypto.subtle.sign(
      'HMAC',
      key,
      new TextEncoder().encode(payload),
    )
    return [...new Uint8Array(sig)]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }

  it('rejects when secret unset', async () => {
    expect(
      await verifySigningWebhook({
        secret: undefined,
        body,
        signatureHeader: 'abc',
        timestampHeader: timestamp,
        now,
      }),
    ).toEqual({ ok: false, reason: 'secret_unset' })
  })

  it('rejects missing signature and stale timestamp', async () => {
    expect(
      (
        await verifySigningWebhook({
          secret: 's',
          body,
          signatureHeader: null,
          timestampHeader: timestamp,
          now,
        })
      ).ok,
    ).toBe(false)
    const stale = String(Number(timestamp) - 3600)
    const signature = await sign('s', `${stale}.${body}`)
    expect(
      await verifySigningWebhook({
        secret: 's',
        body,
        signatureHeader: signature,
        timestampHeader: stale,
        now,
      }),
    ).toEqual({ ok: false, reason: 'timestamp_stale' })
  })

  it('rejects tampered body, accepts valid signature', async () => {
    const signature = await sign('s', `${timestamp}.${body}`)
    expect(
      await verifySigningWebhook({
        secret: 's',
        body: '{"event":"forged"}',
        signatureHeader: signature,
        timestampHeader: timestamp,
        now,
      }),
    ).toEqual({ ok: false, reason: 'signature_mismatch' })
    expect(
      await verifySigningWebhook({
        secret: 's',
        body,
        signatureHeader: `sha256=${signature}`,
        timestampHeader: timestamp,
        now,
      }),
    ).toEqual({ ok: true })
  })
})
