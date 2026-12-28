/**
 * When may demo (mock) data be served?
 *
 * Demo content must never masquerade as real market data. It is allowed
 * only in an explicit demo environment (`NEXT_PUBLIC_DEMO_MODE=1`) or when
 * the deployment is entirely unconfigured (no Supabase, no DATABASE_URL) —
 * the local-preview case `/api/health` already reports as misconfigured.
 * A configured deployment whose database fails must answer with an honest
 * 503 instead of silently substituting the demo catalogue.
 */

type EnvSource = Record<string, string | undefined>

export function isExplicitDemoMode(env: EnvSource): boolean {
  const value = env.NEXT_PUBLIC_DEMO_MODE?.trim().toLowerCase()
  return value === '1' || value === 'true'
}

export function isDataConfigured(env: EnvSource): boolean {
  const supabaseConfigured = Boolean(
    env.NEXT_PUBLIC_SUPABASE_URL?.trim() && env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
  )
  return supabaseConfigured || Boolean(env.DATABASE_URL?.trim())
}

export function canServeDemoData(env: EnvSource): boolean {
  return isExplicitDemoMode(env) || !isDataConfigured(env)
}

export const DATA_UNAVAILABLE_ERROR =
  'Datele sunt temporar indisponibile. Încearcă din nou peste câteva minute.'

export function dataUnavailableBody() {
  return { error: DATA_UNAVAILABLE_ERROR, code: 'data_unavailable' as const }
}
