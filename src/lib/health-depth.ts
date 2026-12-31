/**
 * Health depth (Phase 99, uptime/cost monitoring preparation).
 *
 * Audit finding: public GET /api/health is config-only (env names/
 * states, 200/503) — it does not probe Supabase or D1, so a green
 * health check never proved the databases answer. The admin
 * dashboard badges were inference too (warnings present / db object
 * exists), not probes.
 *
 * Deliberate split after this phase:
 * - Public /api/health stays config-only and now labels itself
 *   depth: 'config-only'. A public deep probe would let anyone
 *   hammer dependencies unauthenticated and learn their state.
 * - Admin dashboard (authenticated) runs real, timeout-bounded
 *   dependency probes and labels the basis. Probe failure is
 *   'unavailable', never silently 'online'.
 * - Uptime itself is still NOT measured in-app and no uptime figure
 *   is claimed anywhere: that needs the external monitor in
 *   docs/uptime-cost-monitoring.md (owner setup, not done).
 */

export type ProbeState = 'ok' | 'unavailable' | 'not_configured'

export interface DependencyProbes {
  supabase: ProbeState
  d1: ProbeState
}

export const HEALTH_DEPTH_PUBLIC = 'config-only'
export const HEALTH_DEPTH_ADMIN = 'config+dependency-probes'

const PROBE_TIMEOUT_MS = 3_000

async function withTimeout<T>(
  work: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('probe timeout')), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Probe Supabase Auth health endpoint. Needs only the public URL +
 * anon key (names already exposed by config checks); returns state
 * only, never body content.
 */
export async function probeSupabase(
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch = fetch,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<ProbeState> {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  if (!url || !anonKey) return 'not_configured'
  try {
    const response = await withTimeout(
      fetchFn(`${url.replace(/\/$/, '')}/auth/v1/health`, {
        headers: { apikey: anonKey },
        cache: 'no-store',
      }),
      timeoutMs,
    )
    return response.ok ? 'ok' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

interface ProbeDb {
  $queryRaw: (query: TemplateStringsArray) => Promise<unknown>
}

/** Probe D1/SQLite with SELECT 1. Null db = not configured here. */
export async function probeD1(
  db: ProbeDb | null,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<ProbeState> {
  if (!db) return 'not_configured'
  try {
    await withTimeout(db.$queryRaw`SELECT 1`, timeoutMs)
    return 'ok'
  } catch {
    return 'unavailable'
  }
}

/** Honest one-line summary of probe results for the admin card. */
export function probeSummary(probes: DependencyProbes): string {
  const label = (state: ProbeState) =>
    state === 'ok'
      ? 'răspunde la sondă'
      : state === 'not_configured'
        ? 'neconfigurat în acest mediu'
        : 'NU răspunde la sondă'
  return `Sonde dependențe (doar admin, timeout ${PROBE_TIMEOUT_MS / 1000}s): Supabase ${label(probes.supabase)}; D1 ${label(probes.d1)}. Sonda publică /api/health verifică doar configurarea, nu bazele de date.`
}
