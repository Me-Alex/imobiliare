/**
 * Agent API keys + webhooks (Phase 48).
 *
 * Security/honesty constraints:
 * - API keys are high-entropy bearer secrets (`hqs_live_…`, 32 random
 *   bytes). Only the SHA-256 hash is stored (migration 20261230090000);
 *   the raw key is returned exactly once at creation and cannot be
 *   recovered — revoke and create a new one instead. The hash column
 *   is not even selectable by the authenticated role.
 * - Keys are scoped (`listings:read`, `viewings:read`), expiring
 *   (expiry is mandatory, max 365 days) and revocable. Revocation and
 *   expiry are enforced in the database RPCs, not only in app code.
 * - Webhook signing secrets (`whsec_…`) must be stored to sign
 *   deliveries, so unlike keys they cannot be hash-only. They are
 *   shown once, never selectable through the table API, and only
 *   handed to the server delivery path by an own-only RPC. There is
 *   no app-level encryption/KMS yet — that residual is documented,
 *   not hidden.
 * - Webhook URLs pass SSRF guards (https only, port 443, no
 *   credentials, no localhost/private/reserved IP literals or
 *   internal suffixes) at creation AND again before every delivery,
 *   redirects are never followed, and delivery has a hard timeout.
 *   Residual: a public hostname can still resolve to a private
 *   address (DNS rebinding) — Workers fetch cannot pin DNS, so this
 *   is stated in docs/agent-api.md instead of claimed away.
 * - Delivery honesty: the test ping is a real signed POST, attempted
 *   exactly once (no retries, no queue), and its real outcome is
 *   recorded. Automatic event dispatch is NOT active yet: event
 *   subscriptions are stored so endpoints can be prepared, and the
 *   UI/docs say plainly that no event is sent automatically today.
 */

export const API_KEY_PREFIX = 'hqs_live_'
export const WEBHOOK_SECRET_PREFIX = 'whsec_'
/** 32 random bytes, base64url without padding = 43 chars. */
export const API_SECRET_BYTES = 32

export const API_SCOPES = ['listings:read', 'viewings:read'] as const
export type ApiScope = (typeof API_SCOPES)[number]

export const API_SCOPE_LABELS: Record<ApiScope, string> = {
  'listings:read': 'Anunțurile tale (citire)',
  'viewings:read': 'Vizionările tale programate (citire, fără date de contact ale clienților)',
}

/**
 * Events an endpoint may subscribe to. `ping` is delivered today (the
 * manual test). The rest are stored subscriptions only — automatic
 * dispatch is not wired yet and must not be presented as live.
 */
export const WEBHOOK_EVENTS = [
  'ping',
  'lead.created',
  'viewing.booked',
  'listing.status_changed',
] as const
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number]

export const WEBHOOK_EVENT_LABELS: Record<WebhookEvent, string> = {
  ping: 'Ping de test (manual, livrat acum)',
  'lead.created': 'Lead nou (abonament stocat; trimiterea automată nu e activă încă)',
  'viewing.booked': 'Vizionare programată (abonament stocat; trimiterea automată nu e activă încă)',
  'listing.status_changed': 'Status anunț schimbat (abonament stocat; trimiterea automată nu e activă încă)',
}

export const WEBHOOK_DISPATCH_HONESTY =
  'Trimiterea automată a evenimentelor nu este activă încă: abonamentele '
  + 'sunt stocate, dar singura livrare reală azi este ping-ul de test, '
  + 'trimis manual, o singură încercare, fără reîncercări. Rezultatul '
  + 'afișat este răspunsul real al serverului tău.'

export const API_KEY_HONESTY =
  'Cheia este afișată o singură dată. Stocăm doar hash-ul ei, deci nu '
  + 'o putem recupera sau reafișa; dacă o pierzi, revoc-o și creează alta. '
  + 'Oricine are cheia poate citi datele din scopurile ei până la expirare '
  + 'sau revocare.'

export const MAX_ACTIVE_API_KEYS = 10
export const MAX_WEBHOOKS = 10
export const API_KEY_NAME_MAX = 80
export const WEBHOOK_NAME_MAX = 80
export const WEBHOOK_URL_MAX = 500
export const API_KEY_EXPIRY_DAYS = [30, 90, 180, 365] as const
export const WEBHOOK_DELIVERY_TIMEOUT_MS = 5_000
export const WEBHOOK_SIGNATURE_TOLERANCE_SECONDS = 300

const API_KEY_RE = /^hqs_live_[A-Za-z0-9_-]{43}$/
const WEBHOOK_SECRET_RE = /^whsec_[A-Za-z0-9_-]{43}$/

export function isApiKeyFormat(value: string): boolean {
  return API_KEY_RE.test(value)
}

export function isWebhookSecretFormat(value: string): boolean {
  return WEBHOOK_SECRET_RE.test(value)
}

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

type RandomBytes = (length: number) => Uint8Array

const defaultRandom: RandomBytes = (length) =>
  crypto.getRandomValues(new Uint8Array(length))

function generateSecret(prefix: string, randomBytes: RandomBytes): string {
  const bytes = randomBytes(API_SECRET_BYTES)
  if (bytes.length !== API_SECRET_BYTES) {
    throw new Error('API secret needs exactly 32 random bytes.')
  }
  return prefix + base64Url(bytes)
}

/** Randomness is injectable for tests; default is WebCrypto. */
export function generateApiKey(randomBytes: RandomBytes = defaultRandom): string {
  return generateSecret(API_KEY_PREFIX, randomBytes)
}

export function generateWebhookSecret(randomBytes: RandomBytes = defaultRandom): string {
  return generateSecret(WEBHOOK_SECRET_PREFIX, randomBytes)
}

/** SHA-256 hex of the raw key — the only form ever stored/sent to the DB. */
export async function hashApiKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/** Non-secret recogniser shown in lists, e.g. `hqs_live_ab12…`. */
export function apiKeyDisplayPrefix(key: string): string {
  return `${key.slice(0, API_KEY_PREFIX.length + 4)}…`
}

// ---------------------------------------------------------------------------
// Row interfaces (explicit; hash/secret columns are never selected)
// ---------------------------------------------------------------------------

export interface ApiKeyRow {
  id: string
  name: string
  key_prefix: string
  scopes: string[]
  expires_at: string
  revoked_at: string | null
  last_used_at: string | null
  created_at: string
}

export interface ApiKeyInfo {
  id: string
  name: string
  keyPrefix: string
  scopes: ApiScope[]
  expiresAt: string
  revokedAt: string | null
  lastUsedAt: string | null
  createdAt: string
  state: 'active' | 'revoked' | 'expired'
}

export function apiKeyState(
  row: Pick<ApiKeyRow, 'revoked_at' | 'expires_at'>,
  now: Date = new Date(),
): ApiKeyInfo['state'] {
  if (row.revoked_at) return 'revoked'
  const expires = new Date(row.expires_at).getTime()
  if (!Number.isFinite(expires) || expires <= now.getTime()) return 'expired'
  return 'active'
}

export function apiKeyInfoFromRow(row: ApiKeyRow, now: Date = new Date()): ApiKeyInfo {
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.key_prefix,
    scopes: row.scopes.filter((scope): scope is ApiScope =>
      (API_SCOPES as readonly string[]).includes(scope)),
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
    state: apiKeyState(row, now),
  }
}

export interface WebhookRow {
  id: string
  name: string
  url: string
  events: string[]
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface WebhookInfo {
  id: string
  name: string
  url: string
  events: WebhookEvent[]
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export function webhookInfoFromRow(row: WebhookRow): WebhookInfo {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    events: row.events.filter((event): event is WebhookEvent =>
      (WEBHOOK_EVENTS as readonly string[]).includes(event)),
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export interface WebhookDeliveryRow {
  id: string
  webhook_id: string
  event: string
  status_code: number | null
  error_kind: string | null
  duration_ms: number | null
  created_at: string
}

/** Identity returned by the agent_api_authenticate RPC. */
export interface AgentApiIdentityRow {
  key_id: string
  agent_id: string
  scopes: string[]
  expires_at: string
}

export interface AgentApiIdentity {
  keyId: string
  agentId: string
  scopes: ApiScope[]
  expiresAt: string
}

export function agentApiIdentityFromRow(row: AgentApiIdentityRow): AgentApiIdentity {
  return {
    keyId: row.key_id,
    agentId: row.agent_id,
    scopes: row.scopes.filter((scope): scope is ApiScope =>
      (API_SCOPES as readonly string[]).includes(scope)),
    expiresAt: row.expires_at,
  }
}

// ---------------------------------------------------------------------------
// Creation validation
// ---------------------------------------------------------------------------

export type Validation<T> =
  | { ok: true; value: T }
  | { ok: false; errors: string[] }

export interface ApiKeyCreateInput {
  name: string
  scopes: ApiScope[]
  expiryDays: number
}

export function validateApiKeyCreate(body: unknown): Validation<ApiKeyCreateInput> {
  const errors: string[] = []
  const record = (body ?? {}) as Record<string, unknown>
  const name = typeof record.name === 'string' ? record.name.trim() : ''
  if (!name || name.length > API_KEY_NAME_MAX) {
    errors.push(`Numele cheii este obligatoriu (max ${API_KEY_NAME_MAX} caractere).`)
  }
  const rawScopes = Array.isArray(record.scopes) ? record.scopes : []
  const scopes = [...new Set(rawScopes.filter((scope): scope is ApiScope =>
    typeof scope === 'string' && (API_SCOPES as readonly string[]).includes(scope)))]
  if (scopes.length === 0 || scopes.length !== rawScopes.length) {
    errors.push('Alege cel puțin un scop valid.')
  }
  const expiryDays = typeof record.expiryDays === 'number' ? record.expiryDays : NaN
  if (!(API_KEY_EXPIRY_DAYS as readonly number[]).includes(expiryDays)) {
    errors.push(`Expirarea trebuie să fie una dintre: ${API_KEY_EXPIRY_DAYS.join(', ')} zile.`)
  }
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, value: { name, scopes, expiryDays } }
}

export function apiKeyExpiryFromDays(days: number, now: Date = new Date()): string {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString()
}

export interface WebhookCreateInput {
  name: string
  url: string
  events: WebhookEvent[]
}

export function validateWebhookCreate(body: unknown): Validation<WebhookCreateInput> {
  const errors: string[] = []
  const record = (body ?? {}) as Record<string, unknown>
  const name = typeof record.name === 'string' ? record.name.trim() : ''
  if (!name || name.length > WEBHOOK_NAME_MAX) {
    errors.push(`Numele webhook-ului este obligatoriu (max ${WEBHOOK_NAME_MAX} caractere).`)
  }
  const urlCheck = validateWebhookUrl(typeof record.url === 'string' ? record.url : '')
  if (!urlCheck.ok) errors.push(urlCheck.error)
  const rawEvents = Array.isArray(record.events) ? record.events : []
  const events = [...new Set(rawEvents.filter((event): event is WebhookEvent =>
    typeof event === 'string' && (WEBHOOK_EVENTS as readonly string[]).includes(event)))]
  if (events.length === 0 || events.length !== rawEvents.length) {
    errors.push('Alege cel puțin un eveniment valid.')
  }
  if (errors.length > 0 || !urlCheck.ok) return { ok: false, errors }
  return { ok: true, value: { name, url: urlCheck.url, events } }
}

// ---------------------------------------------------------------------------
// SSRF guard for webhook URLs
// ---------------------------------------------------------------------------

export type WebhookUrlCheck =
  | { ok: true; url: string }
  | { ok: false; error: string }

const BLOCKED_HOST_SUFFIXES = ['.local', '.internal', '.intranet', '.lan', '.home', '.corp']

function ipv4Octets(hostname: string): number[] | null {
  const match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!match) return null
  const octets = match.slice(1).map(Number)
  return octets.every((octet) => octet <= 255) ? octets : null
}

/** Private, loopback, link-local, CGNAT, multicast and reserved IPv4. */
export function isBlockedIpv4(octets: number[]): boolean {
  const [a, b] = octets as [number, number, number, number]
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT 100.64/10
  if (a === 169 && b === 254) return true // link-local (cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0) return true // 192.0.0/24 + TEST-NET-1 192.0.2/24
  if (a === 198 && (b === 18 || b === 19)) return true // benchmarking
  if (a === 198 && b === 51) return true // TEST-NET-2
  if (a === 203 && b === 0) return true // TEST-NET-3 203.0.113/24
  if (a >= 224) return true // multicast + reserved + broadcast
  return false
}

/** Loopback, unspecified, link-local, unique-local and mapped IPv6. */
export function isBlockedIpv6(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (host === '::1' || host === '::') return true
  if (host.startsWith('fe8') || host.startsWith('fe9')
    || host.startsWith('fea') || host.startsWith('feb')) return true // fe80::/10
  if (host.startsWith('fc') || host.startsWith('fd')) {
    // fc00::/7 unique-local; only when it really is the first hextet.
    if (/^f[cd][0-9a-f]{0,2}:/.test(host) || host === 'fc00' || host === 'fd00') return true
  }
  // IPv4-mapped/compatible forms: judge the embedded IPv4. The URL
  // parser normalises ::ffff:127.0.0.1 to ::ffff:7f00:1, so decode
  // the hex form as well as the dotted one.
  const mapped = host.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/)
  if (mapped) {
    const octets = ipv4Octets(mapped[1]!)
    if (octets && isBlockedIpv4(octets)) return true
    if (host.startsWith('::ffff:') || host.startsWith('::')) return true
  }
  const mappedHex = host.match(/^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
  if (mappedHex) {
    const high = parseInt(mappedHex[1]!, 16)
    const low = parseInt(mappedHex[2]!, 16)
    const octets = [high >> 8, high & 0xff, low >> 8, low & 0xff]
    if (isBlockedIpv4(octets)) return true
    if (host.startsWith('::ffff:')) return true
  }
  if (host.startsWith('ff')) return true // multicast ff00::/8
  return false
}

/**
 * A webhook URL we are willing to POST to from the server. Re-run
 * before every delivery, not only at creation, so a stored row can
 * never become a stored SSRF if the rules tighten later.
 */
export function validateWebhookUrl(raw: string): WebhookUrlCheck {
  const value = raw.trim()
  if (!value || value.length > WEBHOOK_URL_MAX) {
    return { ok: false, error: `URL-ul webhook-ului este obligatoriu (max ${WEBHOOK_URL_MAX} caractere).` }
  }
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return { ok: false, error: 'URL-ul webhook-ului nu este valid.' }
  }
  if (url.protocol !== 'https:') {
    return { ok: false, error: 'Webhook-ul trebuie să folosească https://.' }
  }
  if (url.username || url.password) {
    return { ok: false, error: 'URL-ul webhook-ului nu poate conține utilizator/parolă.' }
  }
  if (url.port && url.port !== '443') {
    return { ok: false, error: 'Webhook-ul trebuie să folosească portul 443.' }
  }
  const hostname = url.hostname.toLowerCase()
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return { ok: false, error: 'Webhook-ul nu poate indica spre localhost.' }
  }
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return { ok: false, error: 'Webhook-ul nu poate indica spre un host intern.' }
  }
  const octets = ipv4Octets(hostname)
  if (octets && isBlockedIpv4(octets)) {
    return { ok: false, error: 'Webhook-ul nu poate indica spre o adresă IP privată/rezervată.' }
  }
  if (hostname.includes(':') && isBlockedIpv6(hostname)) {
    return { ok: false, error: 'Webhook-ul nu poate indica spre o adresă IP privată/rezervată.' }
  }
  // Bare hostnames without a dot are intranet names, not public endpoints.
  if (!octets && !hostname.includes(':') && !hostname.includes('.')) {
    return { ok: false, error: 'Webhook-ul trebuie să fie un host public (cu domeniu).' }
  }
  url.hash = ''
  return { ok: true, url: url.toString() }
}

// ---------------------------------------------------------------------------
// Webhook signing (HMAC-SHA256 over "<unix-seconds>.<body>")
// ---------------------------------------------------------------------------

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/** Header value: `t=<unix-seconds>,v1=<hex hmac of "t.body">`. */
export async function signWebhookPayload(
  secret: string,
  body: string,
  timestampSeconds: number,
): Promise<string> {
  const signature = await hmacSha256Hex(secret, `${timestampSeconds}.${body}`)
  return `t=${timestampSeconds},v1=${signature}`
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index)
  }
  return diff === 0
}

/**
 * Receiver-side verification, exported so docs/tests pin the exact
 * contract: parse `t=…,v1=…`, reject stale/future timestamps beyond
 * the tolerance (replay window), compare in constant time.
 */
export async function verifyWebhookSignature(options: {
  secret: string
  body: string
  signatureHeader: string | null
  nowSeconds?: number
  toleranceSeconds?: number
}): Promise<boolean> {
  const header = options.signatureHeader ?? ''
  const match = header.match(/^t=(\d{1,12}),v1=([0-9a-f]{64})$/)
  if (!match) return false
  const timestamp = Number(match[1])
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000)
  const tolerance = options.toleranceSeconds ?? WEBHOOK_SIGNATURE_TOLERANCE_SECONDS
  if (Math.abs(now - timestamp) > tolerance) return false
  const expected = await hmacSha256Hex(options.secret, `${timestamp}.${options.body}`)
  return timingSafeEqual(expected, match[2]!)
}

export interface WebhookPayload {
  id: string
  event: WebhookEvent
  createdAt: string
  data: Record<string, unknown>
}

export function buildWebhookPayload(
  event: WebhookEvent,
  data: Record<string, unknown>,
  options: { id: string; now?: Date },
): WebhookPayload {
  return {
    id: options.id,
    event,
    createdAt: (options.now ?? new Date()).toISOString(),
    data,
  }
}

/**
 * Classify a real delivery attempt. `delivered` only on a 2xx from
 * the receiver; redirects are failures (never followed — following
 * one would reopen the SSRF hole the URL guard just closed).
 */
export type WebhookDeliveryOutcome =
  | { delivered: true; statusCode: number; errorKind: null }
  | { delivered: false; statusCode: number | null; errorKind: 'http_status' | 'redirect_not_followed' | 'timeout' | 'network' | 'blocked_url' }

export function classifyDeliveryStatus(statusCode: number): WebhookDeliveryOutcome {
  if (statusCode >= 200 && statusCode < 300) {
    return { delivered: true, statusCode, errorKind: null }
  }
  if (statusCode >= 300 && statusCode < 400) {
    return { delivered: false, statusCode, errorKind: 'redirect_not_followed' }
  }
  return { delivered: false, statusCode, errorKind: 'http_status' }
}

/** Pre-migration grace: tables/RPCs absent until 20261230090000 applies. */
export function isAgentApiMissingError(error: { message?: string; code?: string } | null | undefined): boolean {
  if (!error) return false
  const message = error.message ?? ''
  return error.code === '42P01'
    || error.code === '42883'
    || error.code === 'PGRST202'
    || error.code === 'PGRST205'
    || /agent_api_keys|agent_webhooks|agent_webhook_deliveries|agent_api_authenticate|agent_api_properties|agent_api_viewings|agent_webhook_signing_secret/.test(message)
}

export const AGENT_API_NOT_ACTIVATED =
  'API-ul pentru agenți nu este activat încă pe server (migrarea nu a fost aplicată). Nimic nu a fost salvat.'
