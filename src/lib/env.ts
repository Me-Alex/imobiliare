/**
 * Environment configuration checks.
 *
 * Pure and side-effect free: callers decide what to do with the result.
 * Reports variable *names* and coarse states only — never values — so the
 * output is safe to expose from a health endpoint.
 */

export type EnvCheckState = 'ok' | 'missing' | 'invalid'

export interface EnvCheck {
  name: string
  state: EnvCheckState
  required: boolean
}

type EnvSource = Record<string, string | undefined>

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

const CHECKS: Array<{
  name: string
  required: boolean
  validate?: (value: string) => boolean
}> = [
  // Auth and all account data depend on Supabase; without these the app
  // silently degrades to demo/mock paths, which must be visible, not silent.
  { name: 'NEXT_PUBLIC_SUPABASE_URL', required: true, validate: isHttpUrl },
  { name: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', required: true },
  { name: 'NEXT_PUBLIC_SITE_URL', required: false, validate: isHttpUrl },
  // Server-only integrations: absent means the feature is off, not broken.
  { name: 'ZAI_API_KEY', required: false },
  { name: 'RESEND_API_KEY', required: false },
  // Email delivery needs a verified sender too; alert runner needs its
  // shared secret. Absent = feature off (in-app only / admin manual run).
  { name: 'NOTIFICATION_FROM_EMAIL', required: false },
  { name: 'ALERT_RUN_SECRET', required: false },
  // Optional: enables server-side saved-search matching in the runner.
  // Worker secret only — never NEXT_PUBLIC_*, never sent to browsers.
  { name: 'SUPABASE_SERVICE_ROLE_KEY', required: false },
  { name: 'DATABASE_URL', required: false },
  // Explicit demo catalogue opt-in; absent means demo only when unconfigured.
  { name: 'NEXT_PUBLIC_DEMO_MODE', required: false },
  // Remaining optional integrations (Phase 6 inventory, docs/environment.md):
  // absent = feature off or public default endpoint, never silently broken.
  { name: 'CRM_TEAM_EMAILS', required: false },
  { name: 'TWILIO_ACCOUNT_SID', required: false },
  { name: 'TWILIO_AUTH_TOKEN', required: false },
  { name: 'TWILIO_FROM_NUMBER', required: false },
  { name: 'ZAI_API_URL', required: false, validate: isHttpUrl },
  { name: 'ZAI_MODEL', required: false },
  { name: 'OVERPASS_API_URL', required: false, validate: isHttpUrl },
  // Signing provider: unset/internal = click-to-sign (SIMPLE only).
  // external needs all three below or signing reports unavailable.
  { name: 'SIGNING_PROVIDER', required: false },
  { name: 'SIGNING_PROVIDER_NAME', required: false },
  { name: 'SIGNING_API_KEY', required: false },
  { name: 'SIGNING_WEBHOOK_SECRET', required: false },
  { name: 'NOMINATIM_BASE_URL', required: false, validate: isHttpUrl },
  { name: 'OSRM_API_URL', required: false, validate: isHttpUrl },
  { name: 'NEXT_PUBLIC_MAP_TILE_URL', required: false },
  // Must stay unset in production: enables /dev/* preview routes.
  { name: 'NEXT_PUBLIC_ENABLE_DEV_PREVIEWS', required: false },
]

export function checkEnvironment(env: EnvSource): EnvCheck[] {
  return CHECKS.map(({ name, required, validate }) => {
    const value = env[name]?.trim()
    if (!value) return { name, state: 'missing', required }
    if (validate && !validate(value)) return { name, state: 'invalid', required }
    return { name, state: 'ok', required }
  })
}

/** True when every required variable is present and well-formed. */
export function isEnvironmentReady(checks: EnvCheck[]): boolean {
  return checks.every((check) => !check.required || check.state === 'ok')
}
