/**
 * Signing-provider interface (Phase 6 slice 3, eIDAS-ready, vendor-agnostic).
 *
 * Two providers exist:
 *   - `internal` (default): click-to-sign inside the platform, backed by
 *     `document_signers` rows. This is a SIMPLE signature under eIDAS —
 *     it is NOT advanced and NOT qualified, and every surface must label
 *     it as such (see INTERNAL_SIGNING_LABEL).
 *   - `external`: a qualified/advanced provider chosen by the owner
 *     (vendor decision pending). Until a vendor adapter is implemented
 *     AND configured via env, external signing is an explicit
 *     unavailable state — it never falls back to a mock that pretends
 *     to sign, and it never silently downgrades to internal.
 *
 * Selection is env-driven (server-side only):
 *   SIGNING_PROVIDER          unset | "internal" | "external"
 *   SIGNING_PROVIDER_NAME     vendor slug, required for external
 *   SIGNING_API_KEY           vendor credential, required for external
 *   SIGNING_WEBHOOK_SECRET    webhook HMAC secret, required for external
 *
 * An unknown SIGNING_PROVIDER value fails closed (unavailable), so a
 * typo cannot quietly route contracts through click-to-sign.
 *
 * Signature levels under eIDAS:
 *   - SIMPLE:        click-to-sign in the platform (internal provider)
 *   - ADVANCED:      uniquely linked to signer, tamper-evident (AdES)
 *   - QUALIFIED:     equivalent to a handwritten signature (QES)
 */

import type { Document, SignatureRequirement } from './types'

// ─── Labels (single source of truth for honest UI copy) ──────

export const INTERNAL_SIGNING_LABEL =
  'Semnătură simplă în platformă (click-to-sign) — nu este semnătură avansată sau calificată eIDAS.'

export const EXTERNAL_SIGNING_UNAVAILABLE_LABEL =
  'Semnarea avansată/calificată nu este încă activată: furnizorul eIDAS nu este configurat.'

// ─── Types ───────────────────────────────────────────────────

export interface SignerInfo {
  id: string
  name: string
  email: string
  role: 'CLIENT' | 'OWNER' | 'AGENT'
}

export type EnvelopeStatus =
  | 'created' // envelope created, waiting for signatures
  | 'sent' // signing invitations sent
  | 'in_progress' // at least one signer has acted
  | 'completed' // all required signatures collected
  | 'declined' // a signer declined
  | 'expired' // signing window expired
  | 'voided' // cancelled by sender
  | 'error' // provider error

export interface Envelope {
  /** Provider's envelope/transaction ID (internal: document id). */
  id: string
  provider: SigningProviderId
  status: EnvelopeStatus
  /** External signing URL; null for internal (signing happens in-app). */
  signingUrl: string | null
  createdAt: string
  expiresAt: string | null
}

export interface SignatureProof {
  /** Signed document bytes; null until a vendor adapter can fetch them. */
  signedDocument: Uint8Array | null
  certificate: string | null
  timestampToken: string | null
  signerIp: string | null
  signedAt: string
  providerRef: string
}

export interface CreateEnvelopeOptions {
  document: Document
  documentBytes: Uint8Array
  signers: SignerInfo[]
  signatureLevel: SignatureRequirement
  message?: string
  /** Signing link validity in hours. Default: 72. */
  validityHours?: number
}

/** One entry in the signing audit trail (document_events-compatible). */
export interface SigningAuditEntry {
  eventType:
    | 'ENVELOPE_CREATED'
    | 'ENVELOPE_SENT'
    | 'SIGNER_SIGNED'
    | 'SIGNER_DECLINED'
    | 'ENVELOPE_COMPLETED'
    | 'ENVELOPE_EXPIRED'
    | 'ENVELOPE_VOIDED'
    | 'WEBHOOK_RECEIVED'
    | 'WEBHOOK_REJECTED'
  provider: SigningProviderId
  providerRef: string | null
  actorId: string | null
  occurredAt: string
  detail: string | null
}

export class SigningUnavailableError extends Error {
  readonly code = 'signing_unavailable'
  constructor(message: string) {
    super(message)
    this.name = 'SigningUnavailableError'
  }
}

/** The provider interface — implement this per vendor adapter. */
export interface ESignatureProvider {
  readonly id: SigningProviderId
  readonly name: string
  /** Highest eIDAS level this provider can actually produce. */
  readonly maxLevel: 'SIMPLE' | 'ADVANCED' | 'QUALIFIED'
  createEnvelope(options: CreateEnvelopeOptions): Promise<Envelope>
  getEnvelopeStatus(envelopeId: string): Promise<EnvelopeStatus>
  getSignatureProof(envelopeId: string): Promise<SignatureProof>
  cancelEnvelope(envelopeId: string): Promise<void>
}

// ─── Provider selection (env, fail-closed) ───────────────────

export type SigningProviderId = 'internal' | 'external'

export type SigningConfig =
  | { state: 'internal' }
  | { state: 'external'; providerName: string }
  | { state: 'unavailable'; reason: string; missing: string[] }

type EnvSource = Record<string, string | undefined>

const EXTERNAL_REQUIRED = [
  'SIGNING_PROVIDER_NAME',
  'SIGNING_API_KEY',
  'SIGNING_WEBHOOK_SECRET',
] as const

export function resolveSigningConfig(env: EnvSource): SigningConfig {
  const raw = env.SIGNING_PROVIDER?.trim().toLowerCase()
  if (!raw || raw === 'internal') return { state: 'internal' }
  if (raw !== 'external') {
    return {
      state: 'unavailable',
      reason: `SIGNING_PROVIDER necunoscut („${raw}"). Valori acceptate: internal, external.`,
      missing: [],
    }
  }
  const missing = EXTERNAL_REQUIRED.filter((name) => !env[name]?.trim())
  if (missing.length > 0) {
    return {
      state: 'unavailable',
      reason: EXTERNAL_SIGNING_UNAVAILABLE_LABEL,
      missing: [...missing],
    }
  }
  return { state: 'external', providerName: env.SIGNING_PROVIDER_NAME!.trim() }
}

/**
 * Whether a document's required level can be met by the configuration.
 * Internal click-to-sign only ever satisfies SIMPLE; anything higher
 * needs a configured external provider — never a silent downgrade.
 */
export function canSatisfyRequirement(
  config: SigningConfig,
  requirement: SignatureRequirement,
): boolean {
  if (requirement === 'SIMPLE') return config.state !== 'unavailable'
  return config.state === 'external'
}

// ─── Envelope state machine (pure) ───────────────────────────

export interface SignerState {
  status: 'PENDING' | 'SIGNED' | 'DECLINED'
  required: boolean
}

/** Derive envelope status from signer rows (internal provider truth). */
export function envelopeStatusFromSigners(
  signers: SignerState[],
  options: { expiresAt?: string | null; now?: Date } = {},
): EnvelopeStatus {
  if (signers.some((s) => s.status === 'DECLINED')) return 'declined'
  const required = signers.filter((s) => s.required)
  if (required.length > 0 && required.every((s) => s.status === 'SIGNED')) {
    return 'completed'
  }
  if (
    options.expiresAt &&
    (options.now ?? new Date()).getTime() > new Date(options.expiresAt).getTime()
  ) {
    return 'expired'
  }
  if (signers.some((s) => s.status === 'SIGNED')) return 'in_progress'
  return 'created'
}

const TERMINAL: ReadonlySet<EnvelopeStatus> = new Set([
  'completed',
  'declined',
  'expired',
  'voided',
])

export function isTerminalEnvelopeStatus(status: EnvelopeStatus): boolean {
  return TERMINAL.has(status)
}

/** Legal transitions; terminal states never move again. */
export function canTransitionEnvelope(
  from: EnvelopeStatus,
  to: EnvelopeStatus,
): boolean {
  if (from === to) return true
  if (TERMINAL.has(from)) return false
  if (to === 'error') return true
  const order: EnvelopeStatus[] = ['created', 'sent', 'in_progress']
  if (order.includes(from) && order.includes(to)) {
    return order.indexOf(to) > order.indexOf(from)
  }
  return TERMINAL.has(to)
}

// ─── Internal provider (click-to-sign, SIMPLE only) ──────────

/**
 * Internal provider: envelope creation is a no-op wrapper around the
 * existing document_signers flow (signers sign in-app via
 * signViewingDocument). It refuses non-SIMPLE requirements outright.
 */
export class InternalSigningProvider implements ESignatureProvider {
  readonly id = 'internal' as const
  readonly name = 'Intern (click-to-sign)'
  readonly maxLevel = 'SIMPLE' as const

  async createEnvelope(options: CreateEnvelopeOptions): Promise<Envelope> {
    if (options.signatureLevel !== 'SIMPLE') {
      throw new SigningUnavailableError(
        'Semnătura internă este doar simplă; documentul cere nivel avansat/calificat.',
      )
    }
    const now = new Date()
    return {
      id: options.document.id,
      provider: 'internal',
      status: 'created',
      signingUrl: null,
      createdAt: now.toISOString(),
      expiresAt: new Date(
        now.getTime() + (options.validityHours ?? 72) * 3_600_000,
      ).toISOString(),
    }
  }

  async getEnvelopeStatus(_envelopeId: string): Promise<EnvelopeStatus> {
    // Internal status is derived from document_signers rows by the
    // caller via envelopeStatusFromSigners; there is no remote system
    // to poll, so claiming a status here would be fabrication.
    throw new SigningUnavailableError(
      'Starea internă se derivează din document_signers, nu se interoghează.',
    )
  }

  async getSignatureProof(_envelopeId: string): Promise<SignatureProof> {
    throw new SigningUnavailableError(
      'Semnătura simplă nu produce certificat sau document semnat criptografic.',
    )
  }

  async cancelEnvelope(_envelopeId: string): Promise<void> {
    // Nothing remote to cancel; signer rows are managed in-app.
  }
}

/**
 * External provider placeholder: configured-but-no-adapter is still
 * unavailable. A vendor adapter replaces this class; until then every
 * operation fails honestly instead of simulating signatures.
 */
export class UnconfiguredExternalProvider implements ESignatureProvider {
  readonly id = 'external' as const
  // Phase 91 guard: this placeholder produces no signature at all, so it
  // must not advertise QUALIFIED. SIMPLE is the type's floor; every
  // operation below still throws. A real adapter sets its true level.
  readonly maxLevel = 'SIMPLE' as const
  constructor(readonly name: string) {}

  private fail(): never {
    throw new SigningUnavailableError(
      `Adaptorul pentru furnizorul „${this.name}" nu este încă implementat.`,
    )
  }
  async createEnvelope(_options: CreateEnvelopeOptions): Promise<Envelope> {
    this.fail()
  }
  async getEnvelopeStatus(_envelopeId: string): Promise<EnvelopeStatus> {
    this.fail()
  }
  async getSignatureProof(_envelopeId: string): Promise<SignatureProof> {
    this.fail()
  }
  async cancelEnvelope(_envelopeId: string): Promise<void> {
    this.fail()
  }
}

/** Resolve the active provider from env; throws when unavailable. */
export function getSignatureProvider(env: EnvSource): ESignatureProvider {
  const config = resolveSigningConfig(env)
  switch (config.state) {
    case 'internal':
      return new InternalSigningProvider()
    case 'external':
      return new UnconfiguredExternalProvider(config.providerName)
    case 'unavailable':
      throw new SigningUnavailableError(config.reason)
  }
}

// ─── Webhook verification (fail-closed) ──────────────────────

export type WebhookVerification =
  | { ok: true }
  | { ok: false; reason: 'secret_unset' | 'signature_missing' | 'signature_mismatch' | 'timestamp_stale' }

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(payload),
  )
  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Verify a vendor webhook: HMAC-SHA256 hex over `${timestamp}.${body}`,
 * header value optionally `sha256=<hex>`. Fail-closed: no secret, no
 * signature, stale timestamp (>5 min) or mismatch all reject. The
 * exact scheme is confirmed against the chosen vendor's docs when the
 * adapter lands; the fail-closed contract does not change.
 */
export async function verifySigningWebhook(input: {
  secret: string | undefined
  body: string
  signatureHeader: string | null
  timestampHeader: string | null
  now?: Date
}): Promise<WebhookVerification> {
  if (!input.secret?.trim()) return { ok: false, reason: 'secret_unset' }
  if (!input.signatureHeader?.trim()) {
    return { ok: false, reason: 'signature_missing' }
  }
  const timestamp = Number(input.timestampHeader)
  const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000)
  if (!Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > 300) {
    return { ok: false, reason: 'timestamp_stale' }
  }
  const provided = input.signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase()
  const expected = await hmacSha256Hex(
    input.secret.trim(),
    `${input.timestampHeader}.${input.body}`,
  )
  return timingSafeEqualHex(provided, expected)
    ? { ok: true }
    : { ok: false, reason: 'signature_mismatch' }
}
