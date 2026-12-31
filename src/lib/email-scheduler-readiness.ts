/**
 * Email + scheduler readiness (Phase 76, preparation only).
 *
 * Inventoried existing pieces this reuses, unchanged:
 * - Sender: `sendEmail` in src/lib/notifications.ts posts to Resend
 *   only when `emailDeliveryState()` (src/lib/alert-delivery.ts) says
 *   both RESEND_API_KEY and NOTIFICATION_FROM_EMAIL are set; otherwise
 *   notifications record SKIPPED_NOT_CONFIGURED and the UI says email
 *   is not configured. No fake sending exists and none is added here.
 * - Runner: POST /api/alerts/run (src/app/api/alerts/run/route.ts),
 *   authorized by header `x-alert-run-secret` matching ALERT_RUN_SECRET
 *   (constant-time, fail-closed when unset) or a signed-in admin.
 * - Saved-search server matching additionally needs
 *   SUPABASE_SERVICE_ROLE_KEY; without it searches are visit-time only.
 *
 * This module is pure configuration verification: variable NAMES and
 * coarse states only, never values, and it sends nothing. "Configured"
 * here means the names are present and well-formed in this process
 * environment — it cannot prove the provider account, the verified
 * sending domain, or that a scheduler actually calls the endpoint.
 * Those remain manual verification steps (docs/email-scheduler-runbook.md).
 */

import { emailDeliveryState } from './alert-delivery'

export const ALERT_RUN_ENDPOINT = '/api/alerts/run'
export const ALERT_RUN_METHOD = 'POST'
export const ALERT_RUN_SECRET_HEADER = 'x-alert-run-secret'
export const ALERT_RUN_SECRET_ENV = 'ALERT_RUN_SECRET'
/** Hourly is plenty: per-user caps + dedupe make overlaps/retries safe. */
export const ALERT_RUN_RECOMMENDED_CADENCE = 'hourly'

export type EmailSchedulerState =
  | 'not_configured'
  | 'half_configured'
  | 'configured_unverified'

export interface EmailSchedulerFinding {
  level: 'blocker' | 'warning' | 'manual' | 'ok'
  id: string
  message: string
}

export interface EmailSchedulerReadiness {
  email: EmailSchedulerState
  /** Scheduler can authenticate only when the shared secret is set. */
  scheduler: 'not_configured' | 'configured_unverified'
  /** Server-side saved-search matching gate (visit-time only without it). */
  savedSearchMatching: 'not_configured' | 'configured_unverified'
  findings: EmailSchedulerFinding[]
}

type EnvSource = Record<string, string | undefined>

function present(env: EnvSource, name: string): boolean {
  return Boolean(env[name]?.trim())
}

/**
 * Sender shape check only: bare address or `Display Name <address>`.
 * Returns the domain (not a secret; it must be the verified sending
 * domain) or null. Never returns the full value to callers that print.
 */
export function senderDomain(value: string | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null
  const angled = /<([^<>\s]+@[^<>\s]+)>$/.exec(trimmed)
  const address = angled?.[1] ?? (/^\S+@\S+$/.test(trimmed) ? trimmed : null)
  if (!address) return null
  const domain = address.slice(address.lastIndexOf('@') + 1).toLowerCase()
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)
    ? domain
    : null
}

export function assessEmailSchedulerReadiness(env: EnvSource): EmailSchedulerReadiness {
  const findings: EmailSchedulerFinding[] = []
  const add = (level: EmailSchedulerFinding['level'], id: string, message: string) =>
    findings.push({ level, id, message })

  // ── Email sender (paired variables; one alone = honestly off) ──
  const delivery = emailDeliveryState(env)
  let email: EmailSchedulerState
  if (delivery.configured) {
    const domain = senderDomain(env.NOTIFICATION_FROM_EMAIL)
    if (!domain) {
      email = 'half_configured'
      add('blocker', 'email:sender-format',
        'NOTIFICATION_FROM_EMAIL is set but is not a bare address or "Name <address>"; sends would fail. Fix the format (value not shown).')
    } else {
      email = 'configured_unverified'
      add('ok', 'email:configured',
        `RESEND_API_KEY and NOTIFICATION_FROM_EMAIL are set (sender domain ${domain}). Present ≠ verified: confirm the domain is verified in the provider (SPF/DKIM) before expecting delivery.`)
      add('manual', 'email:verify-domain',
        `Verify ${domain} in the email provider (SPF/DKIM/DMARC) and send one real test to your own inbox via the weekly-digest POST or an alert run; record the result. This check sends nothing.`)
    }
  } else if (present(env, 'RESEND_API_KEY') || present(env, 'NOTIFICATION_FROM_EMAIL')) {
    email = 'half_configured'
    const missing = delivery.reason === 'missing_api_key' ? 'RESEND_API_KEY' : 'NOTIFICATION_FROM_EMAIL'
    add('warning', 'email:half-configured',
      `Email is half-configured: ${missing} is missing, so delivery stays honestly not-configured (SKIPPED_NOT_CONFIGURED, in-app only). Set both or neither.`)
  } else {
    email = 'not_configured'
    add('warning', 'email:not-configured',
      'Email is not configured (RESEND_API_KEY + NOTIFICATION_FROM_EMAIL unset): notifications and digest are in-app only and the UI says so. Choose a provider and verified sender to enable.')
  }

  // ── Scheduler secret ──
  let scheduler: EmailSchedulerReadiness['scheduler']
  const secret = env[ALERT_RUN_SECRET_ENV]?.trim()
  if (!secret) {
    scheduler = 'not_configured'
    add('warning', 'scheduler:not-configured',
      `${ALERT_RUN_SECRET_ENV} is unset: no external scheduler can call ${ALERT_RUN_METHOD} ${ALERT_RUN_ENDPOINT} (fail-closed); only a signed-in admin manual run works.`)
  } else {
    scheduler = 'configured_unverified'
    if (secret.length < 32) {
      add('warning', 'scheduler:secret-short',
        `${ALERT_RUN_SECRET_ENV} is set but shorter than 32 characters; generate a long random value instead (length only checked, value never shown).`)
    } else {
      add('ok', 'scheduler:configured',
        `${ALERT_RUN_SECRET_ENV} is set. Present ≠ scheduled: a scheduler must still call ${ALERT_RUN_METHOD} ${ALERT_RUN_ENDPOINT} with header ${ALERT_RUN_SECRET_HEADER}, ${ALERT_RUN_RECOMMENDED_CADENCE}.`)
    }
    add('manual', 'scheduler:verify-call',
      `Point the scheduler at ${ALERT_RUN_METHOD} <site>${ALERT_RUN_ENDPOINT} (${ALERT_RUN_RECOMMENDED_CADENCE}, header ${ALERT_RUN_SECRET_HEADER} from its secret store) and confirm one run returns a JSON report; a non-ok status names the missing prerequisite.`)
  }

  // ── Saved-search server matching ──
  const savedSearchMatching = present(env, 'SUPABASE_SERVICE_ROLE_KEY')
    ? 'configured_unverified'
    : 'not_configured'
  add(savedSearchMatching === 'not_configured' ? 'warning' : 'ok',
    'saved-search-matching',
    savedSearchMatching === 'not_configured'
      ? 'SUPABASE_SERVICE_ROLE_KEY is unset: saved searches are matched at visit time only (labelled); criteria alerts still run. Set it as a Worker secret only if you accept it bypasses RLS.'
      : 'SUPABASE_SERVICE_ROLE_KEY is set: server-side saved-search matching is enabled in the runner (it bypasses RLS; keep it a Worker secret, never NEXT_PUBLIC_*).')

  // ── Email link base ──
  if (!present(env, 'NEXT_PUBLIC_SITE_URL')) {
    add('warning', 'email:site-url',
      'NEXT_PUBLIC_SITE_URL is unset: listing links inside emails fall back to the workers.dev origin. Set the canonical origin before enabling email.')
  }

  add('manual', 'email:provider-choice',
    'Provider choice is the operator decision: Resend is the wired sender; any other provider needs a new sender implementation behind emailDeliveryState() first. Do not paste keys in chat; set Worker secrets directly.')

  return { email, scheduler, savedSearchMatching, findings }
}

export function emailSchedulerBlockers(
  readiness: EmailSchedulerReadiness,
): EmailSchedulerFinding[] {
  return readiness.findings.filter((finding) => finding.level === 'blocker')
}
