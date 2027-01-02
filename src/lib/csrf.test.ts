import { describe, expect, it } from 'vitest'
import { verifySameOrigin } from './csrf'

describe('CSRF Origin guard', () => {
  it('allows GET requests regardless of Origin', () => {
    const req = new Request('https://hqsimobiliare.ro/api/zones', {
      method: 'GET',
      headers: { origin: 'https://evil.example.com' },
    })
    expect(verifySameOrigin(req)).toBeNull()
  })

  it('allows state-changing requests from hqsimobiliare.ro, www, localhost, or without Origin', () => {
    for (const origin of [
      'https://hqsimobiliare.ro',
      'https://www.hqsimobiliare.ro',
      'https://imobiliare.petrisorflorea879.workers.dev',
      'http://localhost:3000',
    ]) {
      const req = new Request('https://hqsimobiliare.ro/api/contact', {
        method: 'POST',
        headers: { origin },
      })
      expect(verifySameOrigin(req)).toBeNull()
    }

    const noOriginReq = new Request('https://hqsimobiliare.ro/api/contact', { method: 'POST' })
    expect(verifySameOrigin(noOriginReq)).toBeNull()
  })

  it('blocks state-changing requests from untrusted third-party origins with 403', async () => {
    const req = new Request('https://hqsimobiliare.ro/api/contact', {
      method: 'POST',
      headers: { origin: 'https://attacker-site.example.org' },
    })
    const res = verifySameOrigin(req)
    expect(res).not.toBeNull()
    expect(res!.status).toBe(403)
  })
})
