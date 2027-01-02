import { createClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it } from 'vitest'
import { handleD1SupabaseRequest } from './handler'
import { HQS_DEMO_ACCOUNTS, MemorySbStore } from './store'
import { hashPassword } from './crypto'

// Test fixture only: the app no longer seeds demo accounts or ships a default password.
const TEST_ACCOUNT_PASSWORD = 'Fixture-' + 'Passw0rd!'

async function seedTestRoleAccounts(store: MemorySbStore) {
  const nowIso = new Date().toISOString()
  const password_hash = await hashPassword(TEST_ACCOUNT_PASSWORD, 1_000)
  for (const demo of HQS_DEMO_ACCOUNTS) {
    await store.createUser({
      id: demo.id,
      email: demo.email,
      password_hash,
      user_metadata: { full_name: demo.fullName, name: demo.fullName, account_type: demo.role },
      app_metadata: { provider: 'email', providers: ['email'] },
      email_confirmed_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    })
    await store.upsertTableRecord('profiles', demo.id, {
      id: demo.id,
      email: demo.email,
      name: demo.fullName,
      full_name: demo.fullName,
      role: demo.role,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    })
    await store.upsertTableRecord('coin_wallets', demo.id, {
      id: demo.id,
      user_id: demo.id,
      balance: demo.initialCoins,
      lifetime_earned: demo.initialCoins,
      lifetime_spent: 0,
      current_streak: 1,
      last_claim_date: '',
      created_at: nowIso,
      updated_at: nowIso,
    })
  }
}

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
    await seedTestRoleAccounts(store)
  })

  it('exposes GoTrue /auth/v1/settings and authenticates all 4 role accounts', async () => {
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
        password: TEST_ACCOUNT_PASSWORD,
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
      password: TEST_ACCOUNT_PASSWORD,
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
      password: TEST_ACCOUNT_PASSWORD,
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
      password: TEST_ACCOUNT_PASSWORD,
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

  it('revokes both access and refresh tokens on local logout and global logout', async () => {
    const anon = makeTestSupabaseClient(store)
    const { data: s1 } = await anon.auth.signInWithPassword({
      email: 'client@hqsimobiliare.ro',
      password: TEST_ACCOUNT_PASSWORD,
    })
    const { data: s2 } = await anon.auth.signInWithPassword({
      email: 'client@hqsimobiliare.ro',
      password: TEST_ACCOUNT_PASSWORD,
    })
    expect(s1.session?.access_token).toBeTruthy()
    expect(s2.session?.access_token).toBeTruthy()

    // Local logout revokes s1 only
    const logout1 = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/logout?scope=local', {
        method: 'POST',
        headers: { Authorization: `Bearer ${s1.session!.access_token}` },
      }),
      store,
    )
    expect(logout1.status).toBe(204)

    // s1 access token is now rejected
    const userAfterLogout1 = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/user', {
        headers: { Authorization: `Bearer ${s1.session!.access_token}` },
      }),
      store,
    )
    expect(userAfterLogout1.status).toBe(401)

    // s1 refresh token is also rejected
    const refresh1 = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: s1.session!.refresh_token }),
      }),
      store,
    )
    expect(refresh1.status).toBe(400)

    // s2 still works until global logout
    const userS2 = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/user', {
        headers: { Authorization: `Bearer ${s2.session!.access_token}` },
      }),
      store,
    )
    expect(userS2.status).toBe(200)

    const logoutGlobal = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/logout?scope=global', {
        method: 'POST',
        headers: { Authorization: `Bearer ${s2.session!.access_token}` },
      }),
      store,
    )
    expect(logoutGlobal.status).toBe(204)

    const userS2AfterGlobal = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/user', {
        headers: { Authorization: `Bearer ${s2.session!.access_token}` },
      }),
      store,
    )
    expect(userS2AfterGlobal.status).toBe(401)
  })

  it('blocks suspended accounts (is_active=false) from login, refresh, user endpoints, and writes', async () => {
    const anon = makeTestSupabaseClient(store)
    const { data: login } = await anon.auth.signInWithPassword({
      email: 'client@hqsimobiliare.ro',
      password: TEST_ACCOUNT_PASSWORD,
    })
    const { data: adminLogin } = await anon.auth.signInWithPassword({
      email: 'admin@hqsimobiliare.ro',
      password: TEST_ACCOUNT_PASSWORD,
    })

    // Admin suspends client
    const adminClient = makeTestSupabaseClient(store, adminLogin.session!.access_token)
    await adminClient
      .from('profiles')
      .update({ is_active: false })
      .eq('id', login.user!.id)

    // Existing token blocked on /user
    const userRes = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/user', {
        headers: { Authorization: `Bearer ${login.session!.access_token}` },
      }),
      store,
    )
    expect(userRes.status).toBe(403)

    // Password login blocked
    const reLogin = await anon.auth.signInWithPassword({
      email: 'client@hqsimobiliare.ro',
      password: TEST_ACCOUNT_PASSWORD,
    })
    expect(reLogin.error).not.toBeNull()

    // REST write blocked (403) for suspended account
    const writeRes = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/rest/v1/favorites', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${login.session!.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ property_id: 'prop-1' }),
      }),
      store,
    )
    expect(writeRes.status).toBe(403)

    // Refresh blocked (403) and revokes the suspended session
    const refreshRes = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: login.session!.refresh_token }),
      }),
      store,
    )
    expect(refreshRes.status).toBe(403)
  })

  it('prevents privilege escalation via POST /rest/v1/profiles and allows only CLIENT/OWNER self-updates', async () => {
    const anon = makeTestSupabaseClient(store)
    const { data: login } = await anon.auth.signInWithPassword({
      email: 'client@hqsimobiliare.ro',
      password: TEST_ACCOUNT_PASSWORD,
    })

    // Attempt to upsert own profile as ADMIN via POST
    const upsertRes = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/rest/v1/profiles', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${login.session!.access_token}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify({
          id: login.user!.id,
          role: 'ADMIN',
          is_active: false,
          full_name: 'Escalation Test',
        }),
      }),
      store,
    )
    expect(upsertRes.status).toBe(201)
    const rows = (await upsertRes.json()) as Array<{ role: string; is_active: boolean }>
    expect(rows[0].role).toBe('CLIENT')
    expect(rows[0].is_active).toBe(true)
  })

  it('supports change password with current_password verification', async () => {
    const anon = makeTestSupabaseClient(store)
    const { data: created } = await anon.auth.signUp({
      email: 'pwchange@exemplu.ro',
      password: 'OldPassword123!',
    })
    const token = created.session!.access_token

    // Wrong current_password rejected
    const bad = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/user', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_password: 'WrongPassword!', password: 'NewPassword456!' }),
      }),
      store,
    )
    expect(bad.status).toBe(400)

    // Correct current_password updates password
    const ok = await handleD1SupabaseRequest(
      new Request('https://hqsimobiliare.ro/api/sb/auth/v1/user', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_password: 'OldPassword123!', password: 'NewPassword456!' }),
      }),
      store,
    )
    expect(ok.status).toBe(200)

    const loginNew = await anon.auth.signInWithPassword({
      email: 'pwchange@exemplu.ro',
      password: 'NewPassword456!',
    })
    expect(loginNew.error).toBeNull()
  })

  it('handles password recovery: 503 when Resend is unset, and full email+verify+reset flow when configured', async () => {
    const prevKey = process.env.RESEND_API_KEY
    const prevFrom = process.env.NOTIFICATION_FROM_EMAIL
    const origFetch = globalThis.fetch

    try {
      delete process.env.RESEND_API_KEY
      delete process.env.NOTIFICATION_FROM_EMAIL

      const noResend = await handleD1SupabaseRequest(
        new Request('https://hqsimobiliare.ro/api/sb/auth/v1/recover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'client@hqsimobiliare.ro' }),
        }),
        store,
      )
      expect(noResend.status).toBe(503)

      // Configure Resend + mock fetch
      process.env.RESEND_API_KEY = 're_test_123'
      process.env.NOTIFICATION_FROM_EMAIL = 'HQS <noreply@hqsimobiliare.ro>'
      let sentText = ''
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).startsWith('https://api.resend.com/emails')) {
          const parsed = JSON.parse(String(init?.body || '{}')) as { text?: string }
          sentText = parsed.text || ''
          return new Response(JSON.stringify({ id: 'email_1' }), { status: 200 })
        }
        return origFetch(input, init)
      }) as typeof fetch

      const okRes = await handleD1SupabaseRequest(
        new Request('https://hqsimobiliare.ro/api/sb/auth/v1/recover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'client@hqsimobiliare.ro' }),
        }),
        store,
      )
      expect(okRes.status).toBe(200)
      const match = sentText.match(/https:\/\/hqsimobiliare\.ro\/api\/sb\/auth\/v1\/verify\?[^\s]+/)
      expect(match?.[0]).toBeTruthy()

      // Verify link issues session and redirects with recovery tokens in hash
      const verifyRes = await handleD1SupabaseRequest(new Request(match![0]), store)
      expect(verifyRes.status).toBe(302)
      const loc = verifyRes.headers.get('Location') || ''
      expect(loc).toContain('access_token=')
      expect(loc).toContain('type=recovery')

      // Token is single-use
      const replayRes = await handleD1SupabaseRequest(new Request(match![0]), store)
      expect(replayRes.status).toBe(302)
      expect(replayRes.headers.get('Location')).toContain('error=otp_expired')
    } finally {
      globalThis.fetch = origFetch
      if (prevKey === undefined) delete process.env.RESEND_API_KEY
      else process.env.RESEND_API_KEY = prevKey
      if (prevFrom === undefined) delete process.env.NOTIFICATION_FROM_EMAIL
      else process.env.NOTIFICATION_FROM_EMAIL = prevFrom
    }
  })

  it('handles Google OAuth: unsupported_provider when unset, and full authorize+callback flow when configured', async () => {
    const prevId = process.env.GOOGLE_CLIENT_ID
    const prevSecret = process.env.GOOGLE_CLIENT_SECRET
    const origFetch = globalThis.fetch

    try {
      delete process.env.GOOGLE_CLIENT_ID
      delete process.env.GOOGLE_CLIENT_SECRET

      const unsetAuth = await handleD1SupabaseRequest(
        new Request('https://hqsimobiliare.ro/api/sb/auth/v1/authorize?provider=google'),
        store,
      )
      expect(unsetAuth.status).toBe(302)
      expect(unsetAuth.headers.get('Location')).toContain('error=unsupported_provider')

      process.env.GOOGLE_CLIENT_ID = 'google-client-id'
      process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret'

      const settingsRes = await handleD1SupabaseRequest(
        new Request('https://hqsimobiliare.ro/api/sb/auth/v1/settings'),
        store,
      )
      const settings = (await settingsRes.json()) as { external: { google: boolean } }
      expect(settings.external.google).toBe(true)

      const authRes = await handleD1SupabaseRequest(
        new Request('https://hqsimobiliare.ro/api/sb/auth/v1/authorize?provider=google&redirect_to=https://hqsimobiliare.ro/?page=login'),
        store,
      )
      expect(authRes.status).toBe(302)
      const googleUrl = new URL(authRes.headers.get('Location')!)
      expect(googleUrl.hostname).toBe('accounts.google.com')
      const state = googleUrl.searchParams.get('state')!
      expect(state).toBeTruthy()

      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const u = String(input)
        if (u.startsWith('https://oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'google_at_123' }), { status: 200 })
        }
        if (u.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
          return new Response(
            JSON.stringify({ email: 'google.user@exemplu.ro', email_verified: true, name: 'Ana Google' }),
            { status: 200 },
          )
        }
        return origFetch(input)
      }) as typeof fetch

      const cbRes = await handleD1SupabaseRequest(
        new Request(`https://hqsimobiliare.ro/api/sb/auth/v1/callback?code=auth_code_1&state=${encodeURIComponent(state)}`),
        store,
      )
      expect(cbRes.status).toBe(302)
      const cbLoc = cbRes.headers.get('Location') || ''
      expect(cbLoc).toContain('access_token=')
      expect(cbLoc).toContain('type=oauth')
    } finally {
      globalThis.fetch = origFetch
      if (prevId === undefined) delete process.env.GOOGLE_CLIENT_ID
      else process.env.GOOGLE_CLIENT_ID = prevId
      if (prevSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET
      else process.env.GOOGLE_CLIENT_SECRET = prevSecret
    }
  })

  it('protects private storage buckets with auth/signed URLs while keeping public photo buckets accessible', async () => {
    const anon = makeTestSupabaseClient(store)
    const { data: clientLogin } = await anon.auth.signInWithPassword({
      email: 'client@hqsimobiliare.ro',
      password: TEST_ACCOUNT_PASSWORD,
    })
    const { data: ownerLogin } = await anon.auth.signInWithPassword({
      email: 'proprietar@hqsimobiliare.ro',
      password: TEST_ACCOUNT_PASSWORD,
    })
    const clientToken = clientLogin.session!.access_token
    const ownerToken = ownerLogin.session!.access_token
    const privatePath = `${clientLogin.user!.id}/doc.pdf`

    // Upload private document as client
    const up = await handleD1SupabaseRequest(
      new Request(`https://hqsimobiliare.ro/api/sb/storage/v1/object/client-documents/${privatePath}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${clientToken}`, 'Content-Type': 'application/pdf' },
        body: new Uint8Array([37, 80, 68, 70]),
      }),
      store,
    )
    expect(up.status).toBe(200)

    // Unauthenticated GET to private bucket is blocked (401)
    const anonGet = await handleD1SupabaseRequest(
      new Request(`https://hqsimobiliare.ro/api/sb/storage/v1/object/public/client-documents/${privatePath}`),
      store,
    )
    expect(anonGet.status).toBe(401)

    // Another non-staff user is blocked (403)
    const otherGet = await handleD1SupabaseRequest(
      new Request(`https://hqsimobiliare.ro/api/sb/storage/v1/object/client-documents/${privatePath}`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      store,
    )
    expect(otherGet.status).toBe(403)

    // Owner can generate a signed URL and fetch with it
    const signRes = await handleD1SupabaseRequest(
      new Request(`https://hqsimobiliare.ro/api/sb/storage/v1/object/sign/client-documents/${privatePath}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${clientToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: 120 }),
      }),
      store,
    )
    expect(signRes.status).toBe(200)
    const { signedURL } = (await signRes.json()) as { signedURL: string }
    expect(signedURL).toContain('?token=')

    const signedGet = await handleD1SupabaseRequest(
      new Request(`https://hqsimobiliare.ro/api/sb/storage/v1${signedURL}`),
      store,
    )
    expect(signedGet.status).toBe(200)
    expect(signedGet.headers.get('Cache-Control')).toContain('private')
  })
})
