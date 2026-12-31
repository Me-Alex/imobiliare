/**
 * Auth readiness (Phase 77, preparation only).
 *
 * Inventoried existing flow, unchanged:
 * - Email/password sign-in and sign-up, plus Google OAuth, all in
 *   src/contexts/auth-context.tsx against Supabase Auth. There is NO
 *   password-reset flow in the repo (no resetPasswordForEmail call) —
 *   the runbook states that gap instead of implying one exists.
 * - Both redirect flows return to the initiating origin's
 *   `/login?auth_callback=google|email` (getAuthCallbackUrl in
 *   src/lib/auth-return.ts). Supabase only honours redirect URLs on
 *   its allow-list, so every origin the site is served from needs
 *   both URLs added in the Supabase dashboard — a manual step this
 *   module can enumerate exactly but cannot perform or verify.
 * - Legacy `?page=login&auth_callback=…` links redirect to `/login`
 *   preserving the callback parameters (src/lib/route-config.ts).
 * - `bun run check:auth` (scripts/check-auth.mjs) is the existing
 *   LIVE check; it needs real env + optional test accounts and is
 *   not run by this preparation. Nothing here claims auth was
 *   live-tested.
 *
 * Pure, names-only: reports variable names/states, never values.
 */

import { getAuthCallbackUrl } from './auth-return'

export const AUTH_CALLBACK_KINDS = ['google', 'email'] as const
export type AuthCallbackKind = (typeof AUTH_CALLBACK_KINDS)[number]

/**
 * Exact Supabase redirect allow-list entries for the given origins:
 * both callback URLs per origin, deduplicated, in input order.
 * Origins may be passed with a path (only the origin is kept);
 * non-http(s) or unparseable entries are dropped and reported via
 * `rejected` so a typo cannot silently shrink the allow-list.
 */
export function requiredAuthAllowList(origins: readonly string[]): {
  urls: string[]
  rejected: string[]
} {
  const urls: string[] = []
  const rejected: string[] = []
  const seenOrigins = new Set<string>()
  for (const raw of origins) {
    let origin: string
    try {
      const parsed = new URL(raw.trim())
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protocol')
      origin = parsed.origin
    } catch {
      rejected.push(raw)
      continue
    }
    if (seenOrigins.has(origin)) continue
    seenOrigins.add(origin)
    for (const kind of AUTH_CALLBACK_KINDS) urls.push(getAuthCallbackUrl(kind, origin))
  }
  return { urls, rejected }
}

export interface AuthReadinessFinding {
  level: 'blocker' | 'warning' | 'manual' | 'ok'
  id: string
  message: string
}

type EnvSource = Record<string, string | undefined>

function present(env: EnvSource, name: string): boolean {
  return Boolean(env[name]?.trim())
}

function isHttpUrl(value: string | undefined): boolean {
  if (!value?.trim()) return false
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

/**
 * Repo-side configuration check. `origins` are the origins the site
 * will be served from (production domain, workers.dev, localhost for
 * dev); the allow-list URLs for them are listed as manual steps.
 */
export function assessAuthReadiness(
  env: EnvSource,
  origins: readonly string[] = [],
): { findings: AuthReadinessFinding[]; allowListUrls: string[] } {
  const findings: AuthReadinessFinding[] = []
  const add = (level: AuthReadinessFinding['level'], id: string, message: string) =>
    findings.push({ level, id, message })

  if (!present(env, 'NEXT_PUBLIC_SUPABASE_URL')) {
    add('blocker', 'env:NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_URL is unset: auth is unavailable and the UI says so (no silent demo login). It must be present at build time, not only as a Worker runtime var.')
  } else if (!isHttpUrl(env.NEXT_PUBLIC_SUPABASE_URL)) {
    add('blocker', 'env:NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_URL is set but is not a valid http(s) URL (value not shown).')
  } else {
    add('ok', 'env:NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL is set (value not shown).')
  }

  if (!present(env, 'NEXT_PUBLIC_SUPABASE_ANON_KEY')) {
    add('blocker', 'env:NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY is unset: auth is unavailable. It must be present at build time.')
  } else {
    add('ok', 'env:NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY is set (value not shown).')
  }

  // Site URL origin joins the allow-list automatically when valid:
  // callbacks return to the initiating origin, so the canonical
  // origin is the one that must be allow-listed in production.
  const allOrigins = [...origins]
  if (isHttpUrl(env.NEXT_PUBLIC_SITE_URL)) {
    allOrigins.unshift(new URL(env.NEXT_PUBLIC_SITE_URL!.trim()).origin)
  } else {
    add('warning', 'env:NEXT_PUBLIC_SITE_URL',
      'NEXT_PUBLIC_SITE_URL is unset or invalid: pass the production origin explicitly so its callback URLs are enumerated; do not rely on the workers.dev fallback in production.')
  }

  const { urls, rejected } = requiredAuthAllowList(allOrigins)
  for (const bad of rejected) {
    add('warning', 'auth:origin-rejected',
      `Origin "${bad}" is not a valid http(s) origin and was excluded from the allow-list enumeration. Fix the typo; its callbacks would be rejected by Supabase.`)
  }
  if (urls.length === 0) {
    add('manual', 'auth:allow-list',
      'No origin supplied: add <origin>/login?auth_callback=google and <origin>/login?auth_callback=email to the Supabase Auth redirect allow-list for EVERY origin the site is served from (production domain, workers.dev while in use, http://localhost:3000 for dev).')
  } else {
    add('manual', 'auth:allow-list',
      `Add these exact URLs to the Supabase Auth redirect allow-list (Authentication → URL Configuration), plus set the Site URL to the production origin: ${urls.join(' · ')}`)
  }

  add('manual', 'auth:providers',
    'In Supabase Auth: email provider enabled (confirm-email setting is an operator choice — sign-up already handles the needs-confirmation state); Google provider enabled with its OAuth client, whose authorized redirect URI is the Supabase callback shown in the dashboard (not the site /login URL).')
  add('manual', 'auth:live-verify',
    'After deploy + allow-list: sign up with a real inbox, follow the confirmation link, sign in with Google, and run bun run check:auth with the production env. None of this has been live-tested by the preparation phases.')
  add('warning', 'auth:no-password-reset',
    'There is no password-reset flow in the repo today: a user who forgets their password has no self-service recovery. Adding one (reset email → /login callback → update password) is a separate approved change; do not promise it in UI copy until then.')

  return { findings, allowListUrls: urls }
}

export function authReadinessBlockers(findings: AuthReadinessFinding[]): AuthReadinessFinding[] {
  return findings.filter((finding) => finding.level === 'blocker')
}
