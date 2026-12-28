import { NextResponse } from 'next/server'
import { checkEnvironment, isEnvironmentReady } from '@/lib/env'

export const dynamic = 'force-dynamic'

/**
 * Liveness + configuration probe for uptime checks and deploy verification.
 * Reports variable names/states only — never values, never database content.
 * 200 when required configuration is present, 503 when the deployment is
 * misconfigured (which previously degraded silently to demo data).
 */
export async function GET() {
  const checks = checkEnvironment(process.env)
  const ready = isEnvironmentReady(checks)
  return NextResponse.json(
    {
      status: ready ? 'ok' : 'misconfigured',
      checks: checks.map(({ name, state, required }) => ({ name, state, required })),
    },
    {
      status: ready ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}
