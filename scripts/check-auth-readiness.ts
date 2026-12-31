/**
 * Auth readiness check (Phase 77, repo-side only).
 * Run: bun run check:auth-readiness [--json] [origin ...]
 *   e.g. bun run check:auth-readiness https://hqsimobiliare.ro http://localhost:3000
 *
 * Prints variable NAMES/states and the exact Supabase redirect
 * allow-list URLs for the given origins (plus NEXT_PUBLIC_SITE_URL).
 * Contacts nothing and proves nothing live — the existing live check
 * is `bun run check:auth`. Runbook: docs/auth-runbook.md
 */
import { assessAuthReadiness, authReadinessBlockers } from '../src/lib/auth-readiness'

const args = process.argv.slice(2)
const origins = args.filter((arg) => !arg.startsWith('--'))
const { findings, allowListUrls } = assessAuthReadiness(process.env, origins)
const blockers = authReadinessBlockers(findings)

if (args.includes('--json')) {
  console.log(JSON.stringify({ liveTested: false, allowListUrls, findings }, null, 2))
} else {
  console.log('HQS Imobiliare auth readiness (repo-side only; auth is not live-tested by this check)')
  for (const finding of findings) {
    console.log(`${finding.level.padEnd(7)} ${finding.id}: ${finding.message}`)
  }
  console.log(
    blockers.length > 0
      ? `\n${blockers.length} blocker(s). See docs/auth-runbook.md.`
      : '\nNo repo-side blockers. Manual dashboard + live-verification steps above still apply.',
  )
}
process.exit(blockers.length > 0 ? 1 : 0)
