import { describe, expect, it } from 'vitest'

import {
  apiKeyDisplayPrefix,
  apiKeyInfoFromRow,
  apiKeyState,
  classifyDeliveryStatus,
  generateApiKey,
  generateWebhookSecret,
  hashApiKey,
  isAgentApiMissingError,
  isApiKeyFormat,
  isWebhookSecretFormat,
  signWebhookPayload,
  validateApiKeyCreate,
  validateWebhookCreate,
  validateWebhookUrl,
  verifyWebhookSignature,
  type ApiKeyRow,
} from './agent-api'
import { deliverWebhook } from './agent-api-server'

const fixedRandom = (length: number) => new Uint8Array(length).fill(7)

describe('api key generation + hashing', () => {
  it('generates prefixed 32-byte keys/secrets in the documented format', () => {
    const key = generateApiKey(fixedRandom)
    expect(key.startsWith('hqs_live_')).toBe(true)
    expect(isApiKeyFormat(key)).toBe(true)
    expect(isApiKeyFormat('hqs_live_short')).toBe(false)
    expect(isApiKeyFormat(key.replace('hqs_live_', 'hqs_test_'))).toBe(false)
    const secret = generateWebhookSecret(fixedRandom)
    expect(isWebhookSecretFormat(secret)).toBe(true)
    expect(() => generateApiKey(() => new Uint8Array(3))).toThrow(/32 random bytes/)
  })

  it('hashes to sha256 hex and the display prefix carries no secret bulk', async () => {
    const key = generateApiKey(fixedRandom)
    const hash = await hashApiKey(key)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toContain(key)
    expect(await hashApiKey(key)).toBe(hash)
    const prefix = apiKeyDisplayPrefix(key)
    expect(prefix).toMatch(/^hqs_live_.{4}…$/)
    expect(key.startsWith(prefix.slice(0, -1))).toBe(true)
  })

  it('derives key state: revoked beats expired beats active', () => {
    const now = new Date('2026-12-30T00:00:00Z')
    expect(apiKeyState({ revoked_at: null, expires_at: '2027-01-30T00:00:00Z' }, now)).toBe('active')
    expect(apiKeyState({ revoked_at: null, expires_at: '2026-12-29T00:00:00Z' }, now)).toBe('expired')
    expect(apiKeyState({ revoked_at: '2026-12-01T00:00:00Z', expires_at: '2027-01-30T00:00:00Z' }, now)).toBe('revoked')
    expect(apiKeyState({ revoked_at: null, expires_at: 'not-a-date' }, now)).toBe('expired')
  })

  it('maps rows without inventing scopes', () => {
    const row: ApiKeyRow = {
      id: 'k1', name: 'CRM', key_prefix: 'hqs_live_ab12…',
      scopes: ['listings:read', 'admin:all'],
      expires_at: '2027-06-30T00:00:00Z', revoked_at: null,
      last_used_at: null, created_at: '2026-12-30T00:00:00Z',
    }
    const info = apiKeyInfoFromRow(row, new Date('2026-12-30T00:00:00Z'))
    expect(info.scopes).toEqual(['listings:read'])
    expect(info.state).toBe('active')
    expect(JSON.stringify(info)).not.toContain('key_hash')
  })
})

describe('creation validation', () => {
  it('accepts scoped expiring keys and rejects the rest', () => {
    expect(validateApiKeyCreate({ name: 'CRM', scopes: ['listings:read'], expiryDays: 90 }).ok).toBe(true)
    expect(validateApiKeyCreate({ name: '', scopes: ['listings:read'], expiryDays: 90 }).ok).toBe(false)
    expect(validateApiKeyCreate({ name: 'x', scopes: [], expiryDays: 90 }).ok).toBe(false)
    expect(validateApiKeyCreate({ name: 'x', scopes: ['admin:all'], expiryDays: 90 }).ok).toBe(false)
    // No never-expiring keys: expiry is mandatory and bounded.
    expect(validateApiKeyCreate({ name: 'x', scopes: ['listings:read'] }).ok).toBe(false)
    expect(validateApiKeyCreate({ name: 'x', scopes: ['listings:read'], expiryDays: 3650 }).ok).toBe(false)
  })

  it('validates webhook creation incl. events', () => {
    expect(validateWebhookCreate({
      name: 'CRM', url: 'https://hooks.example.com/hqs', events: ['ping'],
    }).ok).toBe(true)
    expect(validateWebhookCreate({
      name: 'CRM', url: 'https://hooks.example.com/hqs', events: ['everything'],
    }).ok).toBe(false)
    expect(validateWebhookCreate({
      name: 'CRM', url: 'http://hooks.example.com/hqs', events: ['ping'],
    }).ok).toBe(false)
  })
})

describe('webhook URL SSRF guard', () => {
  it('allows public https endpoints on 443 and strips fragments', () => {
    expect(validateWebhookUrl('https://hooks.example.com/hqs?x=1#frag'))
      .toEqual({ ok: true, url: 'https://hooks.example.com/hqs?x=1' })
    expect(validateWebhookUrl('https://hooks.example.com:443/hqs').ok).toBe(true)
    expect(validateWebhookUrl('https://8.8.8.8/hqs').ok).toBe(true)
  })

  it('blocks scheme, credentials, ports and internal names', () => {
    for (const url of [
      'http://hooks.example.com/hqs',
      'https://user:pass@hooks.example.com/hqs',
      'https://hooks.example.com:8443/hqs',
      'https://localhost/hqs',
      'https://api.localhost/hqs',
      'https://printer.local/hqs',
      'https://db.internal/hqs',
      'https://intranet/hqs',
      'not a url',
      '',
    ]) {
      expect(validateWebhookUrl(url).ok, url).toBe(false)
    }
  })

  it('blocks private/reserved IPv4 literals incl. cloud metadata', () => {
    for (const url of [
      'https://127.0.0.1/hqs',
      'https://10.0.0.5/hqs',
      'https://172.16.0.1/hqs',
      'https://192.168.1.1/hqs',
      'https://169.254.169.254/latest/meta-data',
      'https://100.64.0.1/hqs',
      'https://0.0.0.0/hqs',
      'https://224.0.0.1/hqs',
    ]) {
      expect(validateWebhookUrl(url).ok, url).toBe(false)
    }
  })

  it('blocks loopback/link-local/unique-local/mapped IPv6 literals', () => {
    for (const url of [
      'https://[::1]/hqs',
      'https://[fe80::1]/hqs',
      'https://[fd00::1]/hqs',
      'https://[::ffff:127.0.0.1]/hqs',
      'https://[ff02::1]/hqs',
    ]) {
      expect(validateWebhookUrl(url).ok, url).toBe(false)
    }
    expect(validateWebhookUrl('https://[2606:4700:4700::1111]/hqs').ok).toBe(true)
  })
})

describe('webhook signing', () => {
  it('signs t.body and verifies within tolerance only', async () => {
    const secret = generateWebhookSecret(fixedRandom)
    const body = '{"event":"ping"}'
    const header = await signWebhookPayload(secret, body, 1_700_000_000)
    expect(header).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/)
    expect(await verifyWebhookSignature({
      secret, body, signatureHeader: header, nowSeconds: 1_700_000_100,
    })).toBe(true)
    // Tampered body, wrong secret, stale timestamp, malformed header.
    expect(await verifyWebhookSignature({
      secret, body: '{"event":"lead.created"}', signatureHeader: header, nowSeconds: 1_700_000_100,
    })).toBe(false)
    expect(await verifyWebhookSignature({
      secret: generateWebhookSecret(() => new Uint8Array(32).fill(9)),
      body, signatureHeader: header, nowSeconds: 1_700_000_100,
    })).toBe(false)
    expect(await verifyWebhookSignature({
      secret, body, signatureHeader: header, nowSeconds: 1_700_001_000,
    })).toBe(false)
    expect(await verifyWebhookSignature({
      secret, body, signatureHeader: 'garbage', nowSeconds: 1_700_000_100,
    })).toBe(false)
    expect(await verifyWebhookSignature({
      secret, body, signatureHeader: null, nowSeconds: 1_700_000_100,
    })).toBe(false)
  })
})

describe('delivery classification + attempt', () => {
  it('delivered only on 2xx; redirects are failures', () => {
    expect(classifyDeliveryStatus(200)).toEqual({ delivered: true, statusCode: 200, errorKind: null })
    expect(classifyDeliveryStatus(204).delivered).toBe(true)
    expect(classifyDeliveryStatus(302)).toEqual({
      delivered: false, statusCode: 302, errorKind: 'redirect_not_followed',
    })
    expect(classifyDeliveryStatus(500)).toEqual({
      delivered: false, statusCode: 500, errorKind: 'http_status',
    })
  })

  it('posts a signed ping once, manual redirects, no body read', async () => {
    const secret = generateWebhookSecret(fixedRandom)
    const calls: Array<{ url: string; init: RequestInit }> = []
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response('secret receiver body', { status: 201 })
    }) as typeof fetch
    const attempt = await deliverWebhook({
      url: 'https://hooks.example.com/hqs', secret, event: 'ping',
      data: { message: 'test' }, fetchImpl,
      now: new Date('2026-12-30T00:00:00Z'),
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.init.redirect).toBe('manual')
    const headers = calls[0]!.init.headers as Record<string, string>
    expect(headers['X-HQS-Event']).toBe('ping')
    expect(headers['X-HQS-Delivery']).toBe(attempt.deliveryId)
    const body = calls[0]!.init.body as string
    expect(JSON.parse(body)).toMatchObject({ event: 'ping', id: attempt.deliveryId })
    expect(await verifyWebhookSignature({
      secret, body, signatureHeader: headers['X-HQS-Signature']!,
      nowSeconds: Math.floor(new Date('2026-12-30T00:00:00Z').getTime() / 1000),
    })).toBe(true)
    expect(attempt.outcome).toEqual({ delivered: true, statusCode: 201, errorKind: null })
  })

  it('never fetches a blocked URL and classifies timeout/network', async () => {
    const secret = generateWebhookSecret(fixedRandom)
    let fetched = false
    const blocked = await deliverWebhook({
      url: 'https://169.254.169.254/latest', secret, event: 'ping', data: {},
      fetchImpl: (async () => { fetched = true; return new Response() }) as typeof fetch,
    })
    expect(fetched).toBe(false)
    expect(blocked.outcome).toEqual({ delivered: false, statusCode: null, errorKind: 'blocked_url' })

    const timeout = await deliverWebhook({
      url: 'https://hooks.example.com/hqs', secret, event: 'ping', data: {},
      fetchImpl: (async () => {
        const error = new Error('timed out'); error.name = 'TimeoutError'; throw error
      }) as typeof fetch,
    })
    expect(timeout.outcome.errorKind).toBe('timeout')

    const network = await deliverWebhook({
      url: 'https://hooks.example.com/hqs', secret, event: 'ping', data: {},
      fetchImpl: (async () => { throw new Error('dns') }) as typeof fetch,
    })
    expect(network.outcome.errorKind).toBe('network')
  })
})

describe('pre-migration grace detection', () => {
  it('recognises missing table/RPC errors only', () => {
    expect(isAgentApiMissingError({ code: '42P01', message: 'relation "agent_api_keys" does not exist' })).toBe(true)
    expect(isAgentApiMissingError({ code: 'PGRST202', message: 'agent_api_authenticate not found' })).toBe(true)
    expect(isAgentApiMissingError({ code: '23505', message: 'duplicate key' })).toBe(false)
    expect(isAgentApiMissingError(null)).toBe(false)
  })
})
