import { normalizeAccountRole, type AccountRole } from '@/lib/account-roles'
import {
  hashPassword,
  randomHex,
  sha256Hex,
  signJwtHs256,
  verifyJwtHs256,
  verifyPassword,
} from './crypto'
import type { AuthUserRecord, SbStore } from './store'

const ACCESS_TOKEN_TTL_SECONDS = 3600
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000
const RECOVERY_TOKEN_TTL_MS = 60 * 60 * 1000
const SIGNUP_TOKEN_TTL_MS = 24 * 60 * 60 * 1000
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface AuthenticatedActor {
  user: AuthUserRecord
  role: AccountRole
  isActive: boolean
  sessionId?: string
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  })
}

function authError(status: number, code: string, message: string): Response {
  return jsonResponse(
    {
      code,
      error_code: code,
      error: code,
      msg: message,
      message,
      error_description: message,
    },
    status,
  )
}

function getResendConfig(): { apiKey: string; from: string } | null {
  const apiKey = (process.env.RESEND_API_KEY || '').trim()
  const from = (process.env.NOTIFICATION_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || '').trim()
  if (!apiKey || !from) return null
  return { apiKey, from }
}

function getGoogleOAuthConfig(): { clientId: string; clientSecret: string } | null {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim()
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim()
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret }
}

function isEmailConfirmationRequired(): boolean {
  const v = (process.env.REQUIRE_EMAIL_CONFIRMATION || '').trim().toLowerCase()
  return (v === '1' || v === 'true') && Boolean(getResendConfig())
}

function resolveSafeRedirect(rawRedirect: string | null | undefined, origin: string, fallbackPath = '/?page=login'): URL {
  try {
    const parsed = new URL(rawRedirect || fallbackPath, origin)
    if (parsed.origin !== origin) {
      return new URL(fallbackPath, origin)
    }
    return parsed
  } catch {
    return new URL(fallbackPath, origin)
  }
}

async function sendAuthEmail(params: {
  to: string
  subject: string
  html: string
  text: string
}): Promise<{ ok: boolean; error?: string }> {
  const cfg = getResendConfig()
  if (!cfg) {
    return { ok: false, error: 'Email provider not configured' }
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: cfg.from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      return { ok: false, error: `Resend HTTP ${res.status}: ${detail.slice(0, 200)}` }
    }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Email send failed' }
  }
}

export function toGoTrueUser(user: AuthUserRecord) {
  const provider =
    typeof user.app_metadata?.provider === 'string' ? user.app_metadata.provider : 'email'
  return {
    id: user.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: user.email,
    email_confirmed_at: user.email_confirmed_at,
    phone: '',
    confirmed_at: user.email_confirmed_at,
    last_sign_in_at: user.updated_at,
    app_metadata: user.app_metadata,
    user_metadata: user.user_metadata,
    identities: [
      {
        identity_id: user.id,
        id: user.id,
        user_id: user.id,
        identity_data: {
          email: user.email,
          email_verified: Boolean(user.email_confirmed_at),
          sub: user.id,
          ...user.user_metadata,
        },
        provider,
        last_sign_in_at: user.updated_at,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },
    ],
    created_at: user.created_at,
    updated_at: user.updated_at,
  }
}

async function provisionUserRecords(
  store: SbStore,
  params: {
    userId: string
    email: string
    fullName: string
    role: AccountRole
    avatarUrl?: string
    nowIso: string
  },
) {
  await store.upsertTableRecord('profiles', params.userId, {
    id: params.userId,
    email: params.email,
    name: params.fullName,
    full_name: params.fullName,
    phone: '',
    bio: '',
    avatar_url: params.avatarUrl || '',
    company_name: '',
    license_number: '',
    role: params.role,
    is_active: true,
    notification_preferences: { email: true, price_alerts: true, viewings: true },
    display_preferences: {},
    created_at: params.nowIso,
    updated_at: params.nowIso,
  })

  const welcomeCoins = 50
  await store.upsertTableRecord('coin_wallets', params.userId, {
    id: params.userId,
    user_id: params.userId,
    balance: welcomeCoins,
    lifetime_earned: welcomeCoins,
    lifetime_spent: 0,
    current_streak: 1,
    last_claim_date: '',
    created_at: params.nowIso,
    updated_at: params.nowIso,
  })

  const welcomeTxId = crypto.randomUUID()
  await store.upsertTableRecord('coin_transactions', welcomeTxId, {
    id: welcomeTxId,
    user_id: params.userId,
    type: 'welcome_bonus',
    amount: welcomeCoins,
    balanceAfter: welcomeCoins,
    description: 'Bonus de bun venit HQS Imobiliare',
    timestamp: params.nowIso,
    created_at: params.nowIso,
    updated_at: params.nowIso,
  })
}

async function getProfileStatus(store: SbStore, user: AuthUserRecord): Promise<{ role: AccountRole; isActive: boolean; exists: boolean }> {
  const profiles = await store.listTableRecords('profiles')
  const profile = profiles.find((p) => String(p.id) === user.id)
  return {
    role: normalizeAccountRole(profile?.role ?? user.user_metadata?.account_type),
    isActive: profile ? profile.is_active !== false : true,
    exists: Boolean(profile),
  }
}

async function issueSessionPayload(store: SbStore, user: AuthUserRecord) {
  const secret = await store.getJwtSecret()
  const nowSec = Math.floor(Date.now() / 1000)
  const expiresAt = nowSec + ACCESS_TOKEN_TTL_SECONDS
  const sessionId = crypto.randomUUID()

  const accessToken = await signJwtHs256(
    {
      aud: 'authenticated',
      exp: expiresAt,
      iat: nowSec,
      iss: 'https://hqsimobiliare.ro/api/sb/auth/v1',
      sub: user.id,
      email: user.email,
      phone: '',
      app_metadata: user.app_metadata,
      user_metadata: user.user_metadata,
      role: 'authenticated',
      session_id: sessionId,
    },
    secret,
  )

  const refreshToken = randomHex(32)
  const refreshHash = await sha256Hex(refreshToken)
  const nowIso = new Date().toISOString()
  const refreshExpiresIso = new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString()

  await store.createSession({
    id: sessionId,
    user_id: user.id,
    token_hash: refreshHash,
    expires_at: refreshExpiresIso,
    revoked_at: null,
    created_at: nowIso,
  })

  return {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    expires_at: expiresAt,
    refresh_token: refreshToken,
    user: toGoTrueUser(user),
  }
}

function buildSessionRedirect(target: URL, session: Awaited<ReturnType<typeof issueSessionPayload>>, type: string): Response {
  const hash = new URLSearchParams({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: String(session.expires_in),
    expires_at: String(session.expires_at),
    token_type: 'bearer',
    type,
  })
  target.hash = hash.toString()
  return Response.redirect(target.toString(), 302)
}

export async function authenticateRequestToken(
  store: SbStore,
  request: Request,
): Promise<AuthenticatedActor | null> {
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization')
  const token = authHeader?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!token || token.startsWith('sb_publishable_')) return null

  const secret = await store.getJwtSecret()
  const payload = await verifyJwtHs256(token, secret)
  if (!payload || typeof payload.sub !== 'string') return null

  const sessionId = typeof payload.session_id === 'string' ? payload.session_id : undefined
  if (sessionId) {
    const session = await store.findSessionById(sessionId)
    if (session && (session.revoked_at || Date.parse(session.expires_at) < Date.now())) {
      return null
    }
  }

  const user = await store.findUserById(payload.sub)
  if (!user) return null

  const { role, isActive } = await getProfileStatus(store, user)
  return { user, role, isActive, sessionId }
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await request.json()
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

export async function handleGoTrueAuthRequest(
  store: SbStore,
  request: Request,
  subpath: string,
  url: URL,
): Promise<Response> {
  const method = request.method.toUpperCase()

  // GET /auth/v1/settings
  if (method === 'GET' && subpath === '/settings') {
    const googleEnabled = Boolean(getGoogleOAuthConfig())
    const emailConfigured = Boolean(getResendConfig())
    return jsonResponse({
      external: {
        email: true,
        phone: false,
        google: googleEnabled,
      },
      disable_signup: false,
      mailer_autoconfirm: !isEmailConfirmationRequired(),
      email_recovery_enabled: emailConfigured,
      phone_autoconfirm: false,
      sms_provider: '',
    })
  }

  // GET /auth/v1/authorize (Google OAuth2 Authorization Code flow)
  if (method === 'GET' && subpath === '/authorize') {
    const provider = (url.searchParams.get('provider') || 'google').toLowerCase()
    const safeTarget = resolveSafeRedirect(url.searchParams.get('redirect_to'), url.origin)
    const google = getGoogleOAuthConfig()

    if (provider !== 'google' || !google) {
      safeTarget.searchParams.set('error', 'unsupported_provider')
      safeTarget.searchParams.set(
        'error_description',
        `Unsupported provider: provider ${provider} is not enabled`,
      )
      return Response.redirect(safeTarget.toString(), 302)
    }

    const state = randomHex(24)
    const stateHash = await sha256Hex(state)
    const nowIso = new Date().toISOString()
    await store.createAuthToken({
      id: crypto.randomUUID(),
      user_id: null,
      email: 'oauth@google',
      type: 'oauth_state',
      token_hash: stateHash,
      redirect_to: safeTarget.toString(),
      expires_at: new Date(Date.now() + OAUTH_STATE_TTL_MS).toISOString(),
      used_at: null,
      created_at: nowIso,
    })

    const callbackUri = `${url.origin}/api/sb/auth/v1/callback`
    const googleAuthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    googleAuthUrl.searchParams.set('client_id', google.clientId)
    googleAuthUrl.searchParams.set('redirect_uri', callbackUri)
    googleAuthUrl.searchParams.set('response_type', 'code')
    googleAuthUrl.searchParams.set('scope', 'openid email profile')
    googleAuthUrl.searchParams.set('state', state)
    googleAuthUrl.searchParams.set('prompt', 'select_account')
    return Response.redirect(googleAuthUrl.toString(), 302)
  }

  // GET /auth/v1/callback (Google OAuth2 callback)
  if (method === 'GET' && subpath === '/callback') {
    const oauthError = url.searchParams.get('error')
    const code = url.searchParams.get('code') || ''
    const state = url.searchParams.get('state') || ''
    const fallbackTarget = new URL('/?page=login&auth_callback=google', url.origin)

    if (oauthError) {
      fallbackTarget.searchParams.set('error', oauthError)
      fallbackTarget.searchParams.set('error_description', url.searchParams.get('error_description') || 'Autentificarea Google a fost anulată.')
      return Response.redirect(fallbackTarget.toString(), 302)
    }

    const google = getGoogleOAuthConfig()
    if (!google || !code || !state) {
      fallbackTarget.searchParams.set('error', 'oauth_failed')
      fallbackTarget.searchParams.set('error_description', 'Parametri OAuth invalizi sau configurare lipsă.')
      return Response.redirect(fallbackTarget.toString(), 302)
    }

    const stateHash = await sha256Hex(state)
    const stateRecord = await store.findAuthTokenByHash(stateHash)
    if (
      !stateRecord ||
      stateRecord.type !== 'oauth_state' ||
      stateRecord.used_at ||
      Date.parse(stateRecord.expires_at) < Date.now()
    ) {
      fallbackTarget.searchParams.set('error', 'invalid_state')
      fallbackTarget.searchParams.set('error_description', 'Sesiunea de autentificare Google a expirat. Încearcă din nou.')
      return Response.redirect(fallbackTarget.toString(), 302)
    }
    await store.consumeAuthToken(stateHash)

    const safeTarget = resolveSafeRedirect(stateRecord.redirect_to, url.origin, '/?page=login&auth_callback=google')
    const callbackUri = `${url.origin}/api/sb/auth/v1/callback`

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: google.clientId,
          client_secret: google.clientSecret,
          redirect_uri: callbackUri,
          grant_type: 'authorization_code',
        }).toString(),
      })
      if (!tokenRes.ok) {
        safeTarget.searchParams.set('error', 'oauth_exchange_failed')
        safeTarget.searchParams.set('error_description', 'Schimbul de token Google a eșuat.')
        return Response.redirect(safeTarget.toString(), 302)
      }
      const tokenData = (await tokenRes.json()) as { access_token?: string }
      if (!tokenData.access_token) {
        safeTarget.searchParams.set('error', 'oauth_exchange_failed')
        safeTarget.searchParams.set('error_description', 'Google nu a returnat un token de acces.')
        return Response.redirect(safeTarget.toString(), 302)
      }

      const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      })
      if (!infoRes.ok) {
        safeTarget.searchParams.set('error', 'oauth_profile_failed')
        safeTarget.searchParams.set('error_description', 'Nu s-a putut citi profilul Google.')
        return Response.redirect(safeTarget.toString(), 302)
      }

      const profileInfo = (await infoRes.json()) as {
        email?: string
        email_verified?: boolean
        name?: string
        picture?: string
      }
      const email = (profileInfo.email || '').trim().toLowerCase()
      if (!email || !EMAIL_REGEX.test(email) || profileInfo.email_verified === false) {
        safeTarget.searchParams.set('error', 'email_not_verified')
        safeTarget.searchParams.set('error_description', 'Contul Google trebuie să aibă o adresă de e-mail verificată.')
        return Response.redirect(safeTarget.toString(), 302)
      }

      const nowIso = new Date().toISOString()
      let user = await store.findUserByEmail(email)
      if (user) {
        const status = await getProfileStatus(store, user)
        if (!status.isActive) {
          safeTarget.searchParams.set('error', 'account_disabled')
          safeTarget.searchParams.set('error_description', 'Contul este suspendat. Contactează echipa HQS.')
          return Response.redirect(safeTarget.toString(), 302)
        }
        if (!user.email_confirmed_at) {
          user = (await store.updateUser(user.id, { email_confirmed_at: nowIso, updated_at: nowIso })) ?? user
        }
      } else {
        const userId = crypto.randomUUID()
        const fullName =
          typeof profileInfo.name === 'string' && profileInfo.name.trim()
            ? profileInfo.name.trim().slice(0, 120)
            : email.split('@')[0] || 'Utilizator HQS'
        const randomPasswordHash = await hashPassword(randomHex(24))
        user = {
          id: userId,
          email,
          password_hash: randomPasswordHash,
          user_metadata: {
            full_name: fullName,
            name: fullName,
            avatar_url: profileInfo.picture || '',
            account_type: 'CLIENT',
          },
          app_metadata: {
            provider: 'google',
            providers: ['google'],
          },
          email_confirmed_at: nowIso,
          created_at: nowIso,
          updated_at: nowIso,
        }
        await store.createUser(user)
        await provisionUserRecords(store, {
          userId,
          email,
          fullName,
          role: 'CLIENT',
          avatarUrl: profileInfo.picture || '',
          nowIso,
        })
      }

      const session = await issueSessionPayload(store, user)
      return buildSessionRedirect(safeTarget, session, 'oauth')
    } catch {
      safeTarget.searchParams.set('error', 'oauth_failed')
      safeTarget.searchParams.set('error_description', 'Autentificarea Google nu a putut fi finalizată.')
      return Response.redirect(safeTarget.toString(), 302)
    }
  }

  // POST /auth/v1/signup
  if (method === 'POST' && subpath === '/signup') {
    const body = await readJsonBody(request)
    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const meta =
      body.data && typeof body.data === 'object' && !Array.isArray(body.data)
        ? (body.data as Record<string, unknown>)
        : {}

    if (!rawEmail || !EMAIL_REGEX.test(rawEmail)) {
      return authError(422, 'validation_failed', 'Introdu o adresă de e-mail validă.')
    }
    if (password.length < 6) {
      return authError(422, 'weak_password', 'Password should be at least 6 characters.')
    }

    const existing = await store.findUserByEmail(rawEmail)
    if (existing) {
      return authError(422, 'user_already_exists', 'User already registered')
    }

    const userId = crypto.randomUUID()
    const nowIso = new Date().toISOString()
    const requestedRole = meta.account_type === 'OWNER' ? 'OWNER' : 'CLIENT'
    const fullName =
      typeof meta.full_name === 'string' && meta.full_name.trim()
        ? meta.full_name.trim().slice(0, 120)
        : rawEmail.split('@')[0] || 'Utilizator HQS'

    const requireConfirm = isEmailConfirmationRequired()
    const passwordHash = await hashPassword(password)
    const newUser: AuthUserRecord = {
      id: userId,
      email: rawEmail,
      password_hash: passwordHash,
      user_metadata: {
        ...meta,
        full_name: fullName,
        name: fullName,
        account_type: requestedRole,
      },
      app_metadata: {
        provider: 'email',
        providers: ['email'],
      },
      email_confirmed_at: requireConfirm ? null : nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    }

    await store.createUser(newUser)
    await provisionUserRecords(store, {
      userId,
      email: rawEmail,
      fullName,
      role: requestedRole,
      nowIso,
    })

    if (requireConfirm) {
      const rawToken = randomHex(32)
      const tokenHash = await sha256Hex(rawToken)
      const redirectTo = resolveSafeRedirect(
        url.searchParams.get('redirect_to') || (typeof body.redirect_to === 'string' ? body.redirect_to : undefined),
        url.origin,
        '/?page=login&auth_callback=email',
      )
      await store.createAuthToken({
        id: crypto.randomUUID(),
        user_id: userId,
        email: rawEmail,
        type: 'signup',
        token_hash: tokenHash,
        redirect_to: redirectTo.toString(),
        expires_at: new Date(Date.now() + SIGNUP_TOKEN_TTL_MS).toISOString(),
        used_at: null,
        created_at: nowIso,
      })

      const verifyLink = `${url.origin}/api/sb/auth/v1/verify?token=${encodeURIComponent(rawToken)}&type=signup&redirect_to=${encodeURIComponent(redirectTo.toString())}`
      await sendAuthEmail({
        to: rawEmail,
        subject: 'Confirmă contul tău HQS Imobiliare',
        html: `<p>Bună ${fullName},</p><p>Confirmă adresa de e-mail pentru contul tău HQS Imobiliare:</p><p><a href="${verifyLink}">Confirmă contul</a></p><p>Linkul expiră în 24 de ore.</p>`,
        text: `Bună ${fullName},\n\nConfirmă contul tău HQS Imobiliare deschizând linkul: ${verifyLink}\n\nLinkul expiră în 24 de ore.`,
      })

      return jsonResponse({ user: toGoTrueUser(newUser), session: null }, 200)
    }

    const sessionPayload = await issueSessionPayload(store, newUser)
    return jsonResponse(sessionPayload, 200)
  }

  // POST /auth/v1/token?grant_type=password | refresh_token
  if (method === 'POST' && subpath === '/token') {
    const grantType = url.searchParams.get('grant_type') || 'password'
    const body = await readJsonBody(request)

    if (grantType === 'password') {
      const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      const password = typeof body.password === 'string' ? body.password : ''

      if (!rawEmail || !password) {
        return authError(400, 'invalid_credentials', 'Invalid login credentials')
      }

      const user = await store.findUserByEmail(rawEmail)
      if (!user) {
        return authError(400, 'invalid_credentials', 'Invalid login credentials')
      }

      const valid = await verifyPassword(password, user.password_hash)
      if (!valid) {
        return authError(400, 'invalid_credentials', 'Invalid login credentials')
      }

      if (isEmailConfirmationRequired() && !user.email_confirmed_at) {
        return authError(400, 'email_not_confirmed', 'Email not confirmed')
      }

      const status = await getProfileStatus(store, user)
      if (!status.isActive) {
        return authError(403, 'account_disabled', 'Contul este suspendat. Contactează echipa HQS.')
      }

      if (!status.exists) {
        const nowIso = new Date().toISOString()
        const fullName = String(user.user_metadata?.full_name || user.email.split('@')[0] || 'Utilizator')
        await store.upsertTableRecord('profiles', user.id, {
          id: user.id,
          email: user.email,
          name: fullName,
          full_name: fullName,
          phone: '',
          bio: '',
          avatar_url: '',
          company_name: '',
          license_number: '',
          role: status.role,
          is_active: true,
          notification_preferences: {},
          display_preferences: {},
          created_at: nowIso,
          updated_at: nowIso,
        })
      }

      const sessionPayload = await issueSessionPayload(store, user)
      return jsonResponse(sessionPayload, 200)
    }

    if (grantType === 'refresh_token') {
      const refreshToken = typeof body.refresh_token === 'string' ? body.refresh_token.trim() : ''
      if (!refreshToken) {
        return authError(400, 'invalid_grant', 'Invalid Refresh Token')
      }

      const tokenHash = await sha256Hex(refreshToken)
      const session = await store.findSessionByTokenHash(tokenHash)
      if (!session || session.revoked_at) {
        return authError(400, 'invalid_grant', 'Invalid Refresh Token: Already Used or Revoked')
      }
      if (Date.parse(session.expires_at) < Date.now()) {
        await store.revokeSessionByTokenHash(tokenHash)
        return authError(400, 'invalid_grant', 'Refresh Token Expired')
      }

      const user = await store.findUserById(session.user_id)
      if (!user) {
        return authError(400, 'invalid_grant', 'User not found')
      }

      const status = await getProfileStatus(store, user)
      if (!status.isActive) {
        await store.revokeSessionByTokenHash(tokenHash)
        return authError(403, 'account_disabled', 'Contul este suspendat. Contactează echipa HQS.')
      }

      await store.revokeSessionByTokenHash(tokenHash)
      const nextSession = await issueSessionPayload(store, user)
      return jsonResponse(nextSession, 200)
    }

    return authError(400, 'unsupported_grant_type', `Unsupported grant_type: ${grantType}`)
  }

  // GET /auth/v1/user
  if (method === 'GET' && subpath === '/user') {
    const actor = await authenticateRequestToken(store, request)
    if (!actor) {
      return authError(401, 'bad_jwt', 'Invalid or expired JWT')
    }
    if (!actor.isActive) {
      return authError(403, 'account_disabled', 'Contul este suspendat.')
    }
    return jsonResponse(toGoTrueUser(actor.user), 200)
  }

  // PUT /auth/v1/user
  if (method === 'PUT' && subpath === '/user') {
    const actor = await authenticateRequestToken(store, request)
    if (!actor) {
      return authError(401, 'bad_jwt', 'Invalid or expired JWT')
    }
    if (!actor.isActive) {
      return authError(403, 'account_disabled', 'Contul este suspendat.')
    }

    const body = await readJsonBody(request)
    const patch: {
      password_hash?: string
      user_metadata?: Record<string, unknown>
      updated_at: string
    } = {
      updated_at: new Date().toISOString(),
    }

    if (typeof body.password === 'string') {
      if (body.password.length < 6) {
        return authError(422, 'weak_password', 'Password should be at least 6 characters.')
      }
      if (typeof body.current_password === 'string') {
        const matches = await verifyPassword(body.current_password, actor.user.password_hash)
        if (!matches) {
          return authError(400, 'invalid_credentials', 'Parola curentă este incorectă.')
        }
      }
      patch.password_hash = await hashPassword(body.password)
    }

    if (body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
      patch.user_metadata = {
        ...actor.user.user_metadata,
        ...(body.data as Record<string, unknown>),
      }
    }

    const updated = await store.updateUser(actor.user.id, patch)
    if (!updated) {
      return authError(404, 'user_not_found', 'User not found')
    }
    return jsonResponse({ user: toGoTrueUser(updated), ...toGoTrueUser(updated) }, 200)
  }

  // POST /auth/v1/logout
  if (method === 'POST' && subpath === '/logout') {
    const actor = await authenticateRequestToken(store, request)
    if (actor) {
      const scope = url.searchParams.get('scope')
      if (scope === 'global') {
        await store.revokeSessionsForUser(actor.user.id)
      } else if (actor.sessionId) {
        await store.revokeSessionById(actor.sessionId)
      }
    }
    return new Response(null, { status: 204 })
  }

  // POST /auth/v1/recover (password recovery via Resend)
  if (method === 'POST' && subpath === '/recover') {
    const body = await readJsonBody(request)
    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!rawEmail || !EMAIL_REGEX.test(rawEmail)) {
      return authError(422, 'validation_failed', 'Introdu o adresă de e-mail validă.')
    }

    if (!getResendConfig()) {
      return authError(
        503,
        'email_not_configured',
        'Resetarea parolei prin e-mail nu este activată încă (lipsește configurarea Resend).',
      )
    }

    const user = await store.findUserByEmail(rawEmail)
    if (user) {
      const status = await getProfileStatus(store, user)
      if (status.isActive) {
        const rawToken = randomHex(32)
        const tokenHash = await sha256Hex(rawToken)
        const nowIso = new Date().toISOString()
        const redirectTo = resolveSafeRedirect(
          url.searchParams.get('redirect_to') || (typeof body.redirect_to === 'string' ? body.redirect_to : undefined),
          url.origin,
          '/?page=login&auth_callback=recovery',
        )
        await store.createAuthToken({
          id: crypto.randomUUID(),
          user_id: user.id,
          email: rawEmail,
          type: 'recovery',
          token_hash: tokenHash,
          redirect_to: redirectTo.toString(),
          expires_at: new Date(Date.now() + RECOVERY_TOKEN_TTL_MS).toISOString(),
          used_at: null,
          created_at: nowIso,
        })

        const verifyLink = `${url.origin}/api/sb/auth/v1/verify?token=${encodeURIComponent(rawToken)}&type=recovery&redirect_to=${encodeURIComponent(redirectTo.toString())}`
        const sent = await sendAuthEmail({
          to: rawEmail,
          subject: 'Resetare parolă HQS Imobiliare',
          html: `<p>Ai solicitat resetarea parolei pentru contul tău HQS Imobiliare.</p><p><a href="${verifyLink}">Setează o parolă nouă</a></p><p>Linkul expiră într-o oră. Dacă nu ai solicitat resetarea, ignoră acest mesaj.</p>`,
          text: `Ai solicitat resetarea parolei pentru contul HQS Imobiliare.\n\nSetează o parolă nouă: ${verifyLink}\n\nLinkul expiră într-o oră.`,
        })
        if (!sent.ok) {
          return authError(502, 'email_send_failed', 'Nu am putut trimite e-mailul de resetare. Încearcă din nou.')
        }
      }
    }

    // Always return 200 to prevent account enumeration when email provider is configured
    return jsonResponse({}, 200)
  }

  // GET or POST /auth/v1/verify (confirm signup or complete recovery link)
  if ((method === 'GET' || method === 'POST') && subpath === '/verify') {
    const body = method === 'POST' ? await readJsonBody(request) : {}
    const rawToken =
      method === 'GET'
        ? (url.searchParams.get('token') || url.searchParams.get('token_hash') || '').trim()
        : String(body.token || body.token_hash || '').trim()
    const rawType =
      method === 'GET'
        ? (url.searchParams.get('type') || 'recovery').trim()
        : String(body.type || 'recovery').trim()
    const safeTarget = resolveSafeRedirect(
      url.searchParams.get('redirect_to') || (typeof body.redirect_to === 'string' ? body.redirect_to : undefined),
      url.origin,
      `/?page=login&auth_callback=${rawType === 'recovery' ? 'recovery' : 'email'}`,
    )

    const failVerify = (code: string, message: string) => {
      if (method === 'GET') {
        safeTarget.searchParams.set('error', code)
        safeTarget.searchParams.set('error_description', message)
        return Response.redirect(safeTarget.toString(), 302)
      }
      return authError(400, code, message)
    }

    if (!rawToken || (rawType !== 'recovery' && rawType !== 'signup')) {
      return failVerify('otp_expired', 'Linkul de verificare este invalid sau expirat.')
    }

    const tokenHash = await sha256Hex(rawToken)
    const tokenRecord = await store.findAuthTokenByHash(tokenHash)
    if (
      !tokenRecord ||
      tokenRecord.type !== rawType ||
      tokenRecord.used_at ||
      Date.parse(tokenRecord.expires_at) < Date.now() ||
      !tokenRecord.user_id
    ) {
      return failVerify('otp_expired', 'Linkul de verificare este invalid sau a expirat.')
    }

    let user = await store.findUserById(tokenRecord.user_id)
    if (!user) {
      return failVerify('user_not_found', 'Contul asociat nu mai există.')
    }

    const status = await getProfileStatus(store, user)
    if (!status.isActive) {
      return failVerify('account_disabled', 'Contul este suspendat.')
    }

    await store.consumeAuthToken(tokenHash)

    if (rawType === 'signup' && !user.email_confirmed_at) {
      const nowIso = new Date().toISOString()
      user = (await store.updateUser(user.id, { email_confirmed_at: nowIso, updated_at: nowIso })) ?? user
    }

    const session = await issueSessionPayload(store, user)
    if (method === 'GET') {
      return buildSessionRedirect(safeTarget, session, rawType)
    }
    return jsonResponse(session, 200)
  }

  return authError(404, 'not_found', `Auth endpoint not found: ${method} ${subpath}`)
}
