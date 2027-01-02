import { createClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it } from 'vitest'
import { handleD1SupabaseRequest } from './handler'
import { HQS_DEMO_ACCOUNTS, HQS_DEMO_PASSWORD, MemorySbStore } from './store'

function makeTestSupabaseClient(store: MemorySbStore, accessToken?: string) {
  return createClient('https://hqsimobiliare.ro/api/sb', 'sb_publishable_test_key', {
    global: {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      fetch: async (input, init) => {
        const req = input instanceof Request ? new Request(input, init) : new Request(String(input), init)
        return handleD1SupabaseRequest(req, store)
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}

describe('D1 Supabase Auth, PostgREST, RPC, and Storage Gateway', () => {
  let store: MemorySbStore

  beforeEach(async () => {
    store = new MemorySbStore()
    await store.ensureInitialized()
  })

  it('exposes GoTrue /auth/v1/settings and authenticates all 4 pre-seeded role accounts', async () => {
    const settingsRes = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/settings'),
      store,
    )
    expect(settingsRes.status).toBe(200)
    const settings = (await settingsRes.json()) as { external: { email: boolean } }
    expect(settings.external.email).toBe(true)

    for (const demo of HQS_DEMO_ACCOUNTS) {
      const anonClient = makeTestSupabaseClient(store)
      const { data, error } = await anonClient.auth.signInWithPassword({
        email: demo.email,
        password: HQS_DEMO_PASSWORD,
      })
      expect(error).toBeNull()
      expect(data.session?.access_token).toBeTruthy()
      expect(data.user?.email).toBe(demo.email)

      const authed = makeTestSupabaseClient(store, data.session!.access_token)
      const { data: userRes, error: userErr } = await authed.auth.getUser(data.session!.access_token)
      expect(userErr).toBeNull()
      expect(userRes.user?.id).toBe(demo.id)

      const { data: profile, error: profileErr } = await authed
        .from('profiles')
        .select('id,email,full_name,role,is_active')
        .eq('id', demo.id)
        .maybeSingle()
      expect(profileErr).toBeNull()
      expect(profile?.role).toBe(demo.role)
      expect(profile?.is_active).toBe(true)

      const { data: isAdmin } = await authed.rpc('is_admin_user')
      expect(isAdmin).toBe(demo.role === 'ADMIN')
    }
  })

  it('supports new user signUp with immediate session, welcome coins, duplicate check, and wrong-password rejection', async () => {
    const client = makeTestSupabaseClient(store)

    // Weak password rejected
    const weak = await client.auth.signUp({
      email: 'nou@exemplu.ro',
      password: '123',
    })
    expect(weak.error?.code).toBe('weak_password')

    // Valid OWNER registration
    const created = await client.auth.signUp({
      email: '  Nou.Proprietar@Exemplu.ro ',
      password: 'ParolaPuternica2026!',
      options: {
        data: { full_name: 'Vlad Georgescu', account_type: 'OWNER' },
      },
    })
    expect(created.error).toBeNull()
    expect(created.data.session?.access_token).toBeTruthy()
    expect(created.data.user?.email).toBe('nou.proprietar@exemplu.ro')

    // Duplicate email rejected
    const duplicate = await client.auth.signUp({
      email: 'nou.proprietar@exemplu.ro',
      password: 'ParolaPuternica2026!',
    })
    expect(duplicate.error?.code).toBe('user_already_exists')

    // Wrong password rejected with invalid_credentials
    const badLogin = await client.auth.signInWithPassword({
      email: 'nou.proprietar@exemplu.ro',
      password: 'gresita',
    })
    expect(badLogin.error?.code).toBe('invalid_credentials')

    // Profile and welcome coins provisioned
    const authed = makeTestSupabaseClient(store, created.data.session!.access_token)
    const { data: profile } = await authed
      .from('profiles')
      .select('id,full_name,role,is_active')
      .eq('id', created.data.user!.id)
      .single()
    expect(profile?.full_name).toBe('Vlad Georgescu')
    expect(profile?.role).toBe('OWNER')

    const { data: coins } = await authed.rpc('get_coin_account')
    expect((coins as { wallet: { balance: number } }).wallet.balance).toBe(50)
  })

  it('rotates refresh tokens and prevents replay of consumed refresh tokens', async () => {
    const client = makeTestSupabaseClient(store)
    const login = await client.auth.signInWithPassword({
      email: 'client@hqsimobiliare.ro',
      password: HQS_DEMO_PASSWORD,
    })
    const firstRefresh = login.data.session!.refresh_token

    const refreshRes = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: firstRefresh }),
      }),
      store,
    )
    expect(refreshRes.status).toBe(200)
    const rotated = (await refreshRes.json()) as { access_token: string; refresh_token: string }
    expect(rotated.access_token).toBeTruthy()
    expect(rotated.refresh_token).not.toBe(firstRefresh)

    // Replaying the old refresh token fails closed
    const replayRes = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: firstRefresh }),
      }),
      store,
    )
    expect(replayRes.status).toBe(400)
  })

  it('prevents non-admin privilege escalation on profiles while allowing legitimate profile updates', async () => {
    const anon = makeTestSupabaseClient(store)
    const login = await anon.auth.signInWithPassword({
      email: 'client@hqsimobiliare.ro',
      password: HQS_DEMO_PASSWORD,
    })
    const authed = makeTestSupabaseClient(store, login.data.session!.access_token)
    const userId = login.data.user!.id

    // Attempt to self-escalate to ADMIN is stripped; phone & full_name update succeeds
    const { data: updated, error } = await authed
      .from('profiles')
      .update({ full_name: 'Elena M. Actualizat', phone: '+40 733 111 222', role: 'ADMIN' })
      .eq('id', userId)
      .select('id,full_name,phone,role')
      .single()

    expect(error).toBeNull()
    expect(updated?.full_name).toBe('Elena M. Actualizat')
    expect(updated?.phone).toBe('+40 733 111 222')
    expect(updated?.role).toBe('CLIENT')
  })

  it('supports favorites upsert, daily coin rewards, viewing booking, and embedded Deal Room queries', async () => {
    const anon = makeTestSupabaseClient(store)
    const login = await anon.auth.signInWithPassword({
      email: 'client@hqsimobiliare.ro',
      password: HQS_DEMO_PASSWORD,
    })
    const authed = makeTestSupabaseClient(store, login.data.session!.access_token)
    const userId = login.data.user!.id

    // Favorites upsert + read
    const propUuid = '99999999-9999-4999-8999-999999999901'
    const { error: favErr } = await authed.from('client_favorites').upsert(
      { user_id: userId, property_id: propUuid, source: 'portal' },
      { onConflict: 'user_id,property_id', ignoreDuplicates: true },
    )
    expect(favErr).toBeNull()
    const { data: favs } = await authed.from('client_favorites').select('property_id').eq('user_id', userId)
    expect(favs).toEqual([{ property_id: propUuid }])

    // Claim daily coin reward once, second claim returns daily_limit
    const { data: claim1 } = await authed.rpc('claim_daily_coin_reward')
    expect((claim1 as { alreadyClaimed: boolean; earned: number }).alreadyClaimed).toBe(false)
    expect((claim1 as { earned: number }).earned).toBe(15)

    const { data: claim2 } = await authed.rpc('claim_daily_coin_reward')
    expect((claim2 as { alreadyClaimed: boolean; reason: string }).alreadyClaimed).toBe(true)
    expect((claim2 as { reason: string }).reason).toBe('daily_limit')

    // Book viewing appointment -> automatically links a Deal Room
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString()
    const { data: appt, error: apptErr } = await authed
      .from('appointments')
      .insert({
        client_id: userId,
        client_name: 'Elena Marinescu',
        client_email: 'client@hqsimobiliare.ro',
        property_reference: 'penthouse-panoramic-floreasca',
        property_title: 'Penthouse Panoramic Floreasca',
        requested_at: new Date().toISOString(),
        start_at: tomorrow,
        status: 'PENDING',
      })
      .select('id,property_title,agent_id,status')
      .single()
    expect(apptErr).toBeNull()
    expect(appt?.agent_id).toBe('11111111-1111-4111-8111-111111111103')

    const { data: deals, error: dealsErr } = await authed
      .from('deal_rooms')
      .select('id,title,stage,deal_appointments(appointment_id,appointments(id,property_title,status))')
    expect(dealsErr).toBeNull()
    expect(deals?.length).toBe(1)
    expect(deals?.[0]?.title).toContain('Penthouse Panoramic Floreasca')
  })
})
