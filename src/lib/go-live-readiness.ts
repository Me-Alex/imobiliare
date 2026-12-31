/**
 * Go-live readiness assessment (Phase 71, deploy preparation).
 *
 * Pure and side-effect free. Reports variable *names* and coarse states
 * only — never values — mirroring src/lib/env.ts / GET /api/health, so
 * its output is safe to paste into an issue or chat. It verifies only
 * what can be verified from the repo + the process environment; it
 * cannot see GitHub/Cloudflare/Supabase dashboards and never claims the
 * site is deployed. Dashboard-only items are returned as `manual`.
 */

export type ReadinessLevel = 'blocker' | 'warning' | 'manual' | 'ok'

export interface ReadinessFinding {
  level: ReadinessLevel
  /** Stable machine-readable id, e.g. `env:NEXT_PUBLIC_SUPABASE_URL`. */
  id: string
  message: string
}

export interface RepoFacts {
  /** package.json script names present in the repo. */
  packageScripts: string[]
  /** Raw wrangler.toml text, or null when absent. Names are parsed, values never reported. */
  wranglerToml: string | null
  /** docs/*.md file names present in the repo. */
  docs: string[]
}

type EnvSource = Record<string, string | undefined>

const REQUIRED_ENV = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'] as const

/** Must stay unset in production (docs/environment.md). */
const FORBIDDEN_IN_PRODUCTION = [
  'NEXT_PUBLIC_DEMO_MODE',
  'NEXT_PUBLIC_ENABLE_DEV_PREVIEWS',
  'NEXT_PUBLIC_OUTPUT_EXPORT',
] as const

/** Groups that only work when every member is set (docs/environment.md). */
const PAIRED_ENV: Array<{ names: string[]; feature: string }> = [
  { names: ['RESEND_API_KEY', 'NOTIFICATION_FROM_EMAIL'], feature: 'notification email' },
  {
    names: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER'],
    feature: 'SMS',
  },
]

const REQUIRED_SCRIPTS = ['cf:build', 'cf:verify', 'lint', 'test', 'typecheck'] as const

const REQUIRED_DOCS = [
  'deploy-runbook.md',
  'environment.md',
  'legal-launch.md',
  'demo-cleanup.md',
] as const

/** Secret-shaped names that must never sit in wrangler.toml [vars]. */
const SECRET_NAME = /(SECRET|SERVICE_ROLE|PRIVATE|TOKEN|PASSWORD|_API_KEY$)/

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

function present(env: EnvSource, name: string): boolean {
  return Boolean(env[name]?.trim())
}

/** Variable names declared in wrangler.toml's [vars] table (names only). */
export function wranglerVarNames(toml: string): string[] {
  const names: string[] = []
  let inVars = false
  for (const line of toml.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.startsWith('[')) {
      inVars = trimmed === '[vars]'
      continue
    }
    if (!inVars || trimmed.startsWith('#')) continue
    const match = /^([A-Z][A-Z0-9_]*)\s*=/.exec(trimmed)
    if (match?.[1]) names.push(match[1])
  }
  return names
}

export function assessGoLiveReadiness(env: EnvSource, repo: RepoFacts): ReadinessFinding[] {
  const findings: ReadinessFinding[] = []
  const add = (level: ReadinessLevel, id: string, message: string) =>
    findings.push({ level, id, message })

  for (const name of REQUIRED_ENV) {
    if (!present(env, name)) {
      add('blocker', `env:${name}`, `${name} is not set in this environment (required in production; NEXT_PUBLIC_* must also be present in the builder, not only as Worker runtime vars).`)
    } else if (name.endsWith('_URL') && !isHttpUrl(env[name]!.trim())) {
      add('blocker', `env:${name}`, `${name} is set but is not a valid http(s) URL.`)
    } else {
      add('ok', `env:${name}`, `${name} is set (value not shown).`)
    }
  }

  if (!present(env, 'NEXT_PUBLIC_SITE_URL')) {
    add('warning', 'env:NEXT_PUBLIC_SITE_URL', 'NEXT_PUBLIC_SITE_URL is unset: metadata/sitemap/email links fall back to the workers.dev origin. Set it when the canonical domain is decided.')
  } else if (!isHttpUrl(env.NEXT_PUBLIC_SITE_URL!.trim())) {
    add('warning', 'env:NEXT_PUBLIC_SITE_URL', 'NEXT_PUBLIC_SITE_URL is set but invalid; the app falls back to the workers.dev origin.')
  }

  for (const name of FORBIDDEN_IN_PRODUCTION) {
    if (present(env, name)) {
      add('blocker', `env:${name}`, `${name} is set; it must stay unset in production (docs/environment.md).`)
    }
  }

  for (const { names, feature } of PAIRED_ENV) {
    const set = names.filter((name) => present(env, name))
    if (set.length > 0 && set.length < names.length) {
      const missing = names.filter((name) => !present(env, name))
      add('warning', `env-pair:${feature}`, `${feature} is half-configured: ${set.join(', ')} set, ${missing.join(', ')} missing. The feature stays off until all are set.`)
    }
  }

  if (present(env, 'SIGNING_PROVIDER') && env.SIGNING_PROVIDER!.trim() === 'external') {
    const needed = ['SIGNING_PROVIDER_NAME', 'SIGNING_API_KEY', 'SIGNING_WEBHOOK_SECRET']
    const missing = needed.filter((name) => !present(env, name))
    if (missing.length > 0) {
      add('warning', 'env-pair:signing', `SIGNING_PROVIDER=external but ${missing.join(', ')} missing; signing reports unavailable (fail-closed), never simulated.`)
    }
  }

  for (const script of REQUIRED_SCRIPTS) {
    if (!repo.packageScripts.includes(script)) {
      add('blocker', `script:${script}`, `package.json is missing the "${script}" script the deploy runbook relies on.`)
    }
  }

  if (repo.wranglerToml === null) {
    add('blocker', 'wrangler:missing', 'wrangler.toml is absent; the Workers deploy has no configuration.')
  } else {
    if (!repo.wranglerToml.includes('nodejs_compat')) {
      add('blocker', 'wrangler:nodejs_compat', 'wrangler.toml lacks the nodejs_compat flag OpenNext requires.')
    }
    if (!/\[\[d1_databases\]\]/.test(repo.wranglerToml)) {
      add('warning', 'wrangler:d1', 'wrangler.toml declares no D1 binding; confirm that is intentional (code reads env.DB).')
    }
    for (const name of wranglerVarNames(repo.wranglerToml)) {
      if (SECRET_NAME.test(name)) {
        add('blocker', `wrangler:var:${name}`, `${name} is declared in wrangler.toml [vars]; secrets belong in Worker secrets, never in committed config.`)
      }
    }
  }

  for (const doc of REQUIRED_DOCS) {
    if (!repo.docs.includes(doc)) {
      add('warning', `doc:${doc}`, `docs/${doc} is missing; the runbook set is incomplete.`)
    }
  }

  // Things no repo-side check can verify. Listed so a green run is
  // never mistaken for "deployed" or "live".
  add('manual', 'manual:deploy-path', 'Pick exactly ONE deploy path (GitHub Actions or Workers Builds) and confirm the other is disabled — dashboards only, not verifiable from the repo.')
  add('manual', 'manual:deploy-credentials', 'Confirm fresh deploy credentials exist in the chosen path (names in docs/deploy-runbook.md); rotate the tokens pasted in chat on 2026-12-27 first (docs/token-rotation.md).')
  add('manual', 'manual:post-deploy-smoke', 'After deploying, run the post-deploy smoke list in docs/deploy-runbook.md (/api/health, /opengraph-image, auth callbacks). This checker does not deploy anything.')

  return findings
}

export function readinessBlockers(findings: ReadinessFinding[]): ReadinessFinding[] {
  return findings.filter((finding) => finding.level === 'blocker')
}
