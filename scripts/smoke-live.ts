/**
 * Live verification smoke (Phase 78).
 * Run: bun run smoke:live <base-url> [--json]
 *   e.g. bun run smoke:live https://hqsimobiliare.ro
 *        bun run smoke:live http://localhost:3000
 *
 * Read-only GETs against the given origin: public routes, health,
 * OG image, sitemap, robots, noindex drafts/login, anonymous admin
 * rejection, legacy redirect. Exit 1 when any check fails; every
 * failure prints the observed status/detail. A pass proves only
 * that THIS origin served these surfaces at run time — not auth,
 * email, or data correctness. Runbook: docs/live-verification.md
 */
import { runLiveSmoke, type SmokeFetch } from '../src/lib/live-smoke'

const args = process.argv.slice(2)
const baseUrl = args.find((arg) => !arg.startsWith('--')) ?? process.env.SMOKE_BASE_URL

if (!baseUrl) {
  console.error('Usage: bun run smoke:live <base-url> [--json]  (or set SMOKE_BASE_URL)')
  process.exit(2)
}

const fetchFn: SmokeFetch = async (url, init) => {
  const response = await fetch(url, {
    redirect: init?.redirect ?? 'follow',
    signal: AbortSignal.timeout(20_000),
    headers: { 'user-agent': 'hqs-live-smoke (read-only verification)' },
  })
  return {
    status: response.status,
    headers: response.headers,
    text: () => response.text(),
    arrayBuffer: () => response.arrayBuffer(),
  }
}

const report = await runLiveSmoke(baseUrl, fetchFn)

if (args.includes('--json')) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(`HQS Imobiliare live smoke against ${report.baseUrl} (read-only)`)
  for (const result of report.results) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'} ${result.path} — ${result.detail}`)
  }
  console.log(`\n${report.passed} passed, ${report.failed} failed.`)
  console.log(report.ok
    ? 'All smoke checks passed for this origin. Auth/email/data still need their runbooks.'
    : 'Smoke FAILED for this origin. Fix the failures above; see docs/live-verification.md.')
}
process.exit(report.ok ? 0 : 1)
