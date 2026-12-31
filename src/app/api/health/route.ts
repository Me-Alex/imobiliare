import { NextResponse } from 'next/server'
import { checkEnvironment, isEnvironmentReady } from '@/lib/env'
import { HEALTH_DEPTH_PUBLIC } from '@/lib/health-depth'

export const dynamic = 'force-dynamic'

/**
 * Liveness + configuration probe for uptime checks and deploy verification.
 * Reports variable names/states only — never values, never database content.
 * 200 when required configuration is present, 503 when the deployment is
 * misconfigured (which previously degraded silently to demo data).
 * Phase 99 depth audit: this probe is config-only by design and labels
 * itself depth: 'config-only' — it does NOT prove Supabase/D1 answer.
 * Real dependency probes run admin-only (health-depth.ts); uptime
 * itself needs the external monitor (docs/uptime-cost-monitoring.md).
 */
export async function GET() {
  const checks = checkEnvironment(process.env)
  const ready = isEnvironmentReady(checks)
  return NextResponse.json(
    {
      status: ready ? 'ok' : 'misconfigured',
      depth: HEALTH_DEPTH_PUBLIC,
      checks: checks.map(({ name, state, required }) => ({ name, state, required })),
    },
    {
      status: ready ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}
