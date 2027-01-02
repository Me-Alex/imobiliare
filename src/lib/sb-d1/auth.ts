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
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface AuthenticatedActor {
  user: AuthUserRecord
  role: AccountRole
  isActive: boolean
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

export function toGoTrueUser(user: AuthUserRecord) {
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
        provider: 'email',
        last_sign_in_at: user.updated_at,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },
    ],
    created_at: user.created_at,
    updated_at: user.updated_at,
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
      aal: 'aal1',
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

  const user = await store.findUserById(payload.sub)
  if (!user) return null

  const profiles = await store.listTableRecords('profiles')
  const profile = profiles.find((p) => String(p.id) === user.id)
  const role = normalizeAccountRole(profile?.role ?? user.user_metadata?.account_type)
  const isActive = profile ? profile.is_active !== false : true

  return { user, role, isActive }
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
    const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
    return jsonResponse({
      external: {
        email: true,
        phone: false,
        google: googleEnabled,
      },
      disable_signup: false,
      mailer_autoconfirm: true,
      phone_autoconfirm: false,
      sms_provider: '',
    })
  }

  // GET /auth/v1/authorize (OAuth redirect fallback)
  if (method === 'GET' && subpath === '/authorize') {
    const provider = url.searchParams.get('provider') || 'google'
    const redirectTo = url.searchParams.get('redirect_to') || `${url.origin}/?page=login`
    let safeTarget: URL
    try {
      safeTarget = new URL(redirectTo, url.origin)
      if (safeTarget.origin !== url.origin) {
        safeTarget = new URL('/?page=login', url.origin)
      }
    } catch {
      safeTarget = new URL('/?page=login', url.origin)
    }
    safeTarget.searchParams.set('error', 'unsupported_provider')
    safeTarget.searchParams.set(
      'error_description',
      `Unsupported provider: provider ${provider} is not enabled`,
    )
    return Response.redirect(safeTarget.toString(), 302)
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
      email_confirmed_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    }

    await store.createUser(newUser)

    // Provision active profile row + 50 HQS Monede welcome wallet immediately
    await store.upsertTableRecord('profiles', userId, {
      id: userId,
      email: rawEmail,
      name: fullName,
      full_name: fullName,
      phone: '',
      bio: '',
      avatar_url: '',
      company_name: '',
      license_number: '',
      role: requestedRole,
      is_active: true,
      notification_preferences: { email: true, price_alerts: true, viewings: true },
      display_preferences: {},
      created_at: nowIso,
      updated_at: nowIso,
    })

    const welcomeCoins = 50
    await store.upsertTableRecord('coin_wallets', userId, {
      id: userId,
      user_id: userId,
      balance: welcomeCoins,
      lifetime_earned: welcomeCoins,
      lifetime_spent: 0,
      current_streak: 1,
      last_claim_date: '',
      created_at: nowIso,
      updated_at: nowIso,
    })

    const welcomeTxId = crypto.randomUUID()
    await store.upsertTableRecord('coin_transactions', welcomeTxId, {
      id: welcomeTxId,
      user_id: userId,
      type: 'welcome_bonus',
      amount: welcomeCoins,
      balanceAfter: welcomeCoins,
      description: 'Bonus de bun venit HQS Imobiliare',
      timestamp: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    })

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

      // Ensure a matching profile row exists even if previously deleted or migrated
      const profiles = await store.listTableRecords('profiles')
      if (!profiles.some((p) => String(p.id) === user.id)) {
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
          role: normalizeAccountRole(user.user_metadata?.account_type),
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
    return jsonResponse(toGoTrueUser(actor.user), 200)
  }

  // PUT /auth/v1/user
  if (method === 'PUT' && subpath === '/user') {
    const actor = await authenticateRequestToken(store, request)
    if (!actor) {
      return authError(401, 'bad_jwt', 'Invalid or expired JWT')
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
      } else {
        const authHeader = request.headers.get('Authorization') || ''
        const token = authHeader.match(/^Bearer\s+(\S+)$/i)?.[1]
        if (token) {
          const secret = await store.getJwtSecret()
          const payload = await verifyJwtHs256(token, secret)
          if (payload && typeof payload.session_id === 'string') {
            // Best-effort session cleanup
          }
        }
      }
    }
    return new Response(null, { status: 204 })
  }

  // POST /auth/v1/recover (password recovery acknowledgement)
  if (method === 'POST' && subpath === '/recover') {
    return jsonResponse({}, 200)
  }

  return authError(404, 'not_found', `Auth endpoint not found: ${method} ${subpath}`)
}
