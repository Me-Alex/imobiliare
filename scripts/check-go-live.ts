/**
 * Repo-side go-live readiness check (Phase 71). Run: bun run check:go-live [--json]
 *
 * Reads package.json / wrangler.toml / docs/ and the process
 * environment, prints findings with variable NAMES only (never
 * values), and exits 1 when blockers exist. It deploys nothing,
 * contacts no service, and cannot see GitHub/Cloudflare/Supabase
 * dashboards — dashboard items are reported as manual steps.
 * Runbook: docs/deploy-runbook.md
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assessGoLiveReadiness,
  readinessBlockers,
  type RepoFacts,
} from '../src/lib/go-live-readiness'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

function repoFacts(): RepoFacts {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>
  }
  const wranglerPath = path.join(root, 'wrangler.toml')
  const docsDir = path.join(root, 'docs')
  return {
    packageScripts: Object.keys(pkg.scripts ?? {}),
    wranglerToml: existsSync(wranglerPath) ? readFileSync(wranglerPath, 'utf8') : null,
    docs: existsSync(docsDir) ? readdirSync(docsDir).filter((name) => name.endsWith('.md')) : [],
  }
}

const findings = assessGoLiveReadiness(process.env, repoFacts())
const blockers = readinessBlockers(findings)

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ deployed: false, blockers: blockers.length, findings }, null, 2))
} else {
  console.log('HQS Imobiliare go-live readiness (repo-side only; nothing is deployed by this check)')
  for (const finding of findings) {
    console.log(`${finding.level.padEnd(7)} ${finding.id}: ${finding.message}`)
  }
  console.log(
    blockers.length > 0
      ? `\n${blockers.length} blocker(s). Fix them, then follow docs/deploy-runbook.md.`
      : '\nNo repo-side blockers. Manual dashboard steps above still apply; see docs/deploy-runbook.md.',
  )
}
process.exit(blockers.length > 0 ? 1 : 0)
