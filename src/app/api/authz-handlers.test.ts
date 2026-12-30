import { describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * Handler-level authorization: guarded routes reject unauthenticated
 * requests with 401 before touching any data layer. The Supabase client
 * factory is mocked so no network or credentials are involved; without a
 * Bearer token the guard must not even construct a client.
 */

const createAuthenticatedSupabaseClient = vi.fn()
vi.mock('@/lib/supabase', () => ({ createAuthenticatedSupabaseClient }))

const request = (path: string, init?: { method?: string; body?: string }) =>
  new NextRequest(`https://example.test${path}`, init)

describe('guarded route handlers reject unauthenticated requests', () => {
  it('GET /api/leads → 401', async () => {
    const { GET } = await import('./leads/route')
    expect((await GET(request('/api/leads'))).status).toBe(401)
  })

  it('POST /api/leads → 401', async () => {
    const { POST } = await import('./leads/route')
    const response = await POST(request('/api/leads', { method: 'POST', body: '{}' }))
    expect(response.status).toBe(401)
  })

  it('GET /api/offers → 401', async () => {
    const { GET } = await import('./offers/route')
    expect((await GET(request('/api/offers'))).status).toBe(401)
  })

  it('PATCH /api/properties/trust → 401', async () => {
    const { PATCH } = await import('./properties/trust/route')
    const response = await PATCH(request('/api/properties/trust', { method: 'PATCH', body: '{}' }))
    expect(response.status).toBe(401)
  })

  it('GET /api/notifications → 401', async () => {
    const { GET } = await import('./notifications/route')
    expect((await GET(request('/api/notifications'))).status).toBe(401)
  })

  it('GET /api/price-alerts → 401', async () => {
    const { GET } = await import('./price-alerts/route')
    expect((await GET(request('/api/price-alerts'))).status).toBe(401)
  })

  it('POST /api/deals/messages/notify → 401', async () => {
    const { POST } = await import('./deals/messages/notify/route')
    const response = await POST(request('/api/deals/messages/notify', { method: 'POST', body: '{}' }))
    expect(response.status).toBe(401)
  })

  it('POST /api/deals/offers/notify → 401', async () => {
    const { POST } = await import('./deals/offers/notify/route')
    const response = await POST(request('/api/deals/offers/notify', { method: 'POST', body: '{}' }))
    expect(response.status).toBe(401)
  })

  it('POST /api/alerts/run without secret or admin session → 401', async () => {
    delete process.env.ALERT_RUN_SECRET
    const { POST } = await import('./alerts/run/route')
    const response = await POST(request('/api/alerts/run', { method: 'POST' }))
    expect(response.status).toBe(401)
  })

  it('never constructs a Supabase client for tokenless requests', () => {
    expect(createAuthenticatedSupabaseClient).not.toHaveBeenCalled()
  })
})
