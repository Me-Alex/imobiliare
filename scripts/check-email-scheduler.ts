/**
 * Email + scheduler readiness check (Phase 76).
 * Run: bun run check:email-scheduler [--json]
 *
 * Reads only the process environment and prints variable NAMES and
 * coarse states (never values). It sends no email, calls no endpoint,
 * and cannot see the provider/scheduler dashboards — "configured"
 * means present-and-well-formed here, not verified live.
 * Runbook: docs/email-scheduler-runbook.md
 */
import {
  assessEmailSchedulerReadiness,
  emailSchedulerBlockers,
} from '../src/lib/email-scheduler-readiness'

const readiness = assessEmailSchedulerReadiness(process.env)
const blockers = emailSchedulerBlockers(readiness)

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ sent: false, ...readiness }, null, 2))
} else {
  console.log('HQS Imobiliare email + scheduler readiness (repo-side only; nothing is sent by this check)')
  console.log(`email: ${readiness.email} · scheduler: ${readiness.scheduler} · saved-search matching: ${readiness.savedSearchMatching}`)
  for (const finding of readiness.findings) {
    console.log(`${finding.level.padEnd(7)} ${finding.id}: ${finding.message}`)
  }
  console.log(
    blockers.length > 0
      ? `\n${blockers.length} blocker(s). See docs/email-scheduler-runbook.md.`
      : '\nNo blockers. Manual verification steps above still apply; see docs/email-scheduler-runbook.md.',
  )
}
process.exit(blockers.length > 0 ? 1 : 0)
