import { NextRequest, NextResponse } from 'next/server'
import { secretMatches } from '@/lib/alert-delivery'
import { runAlertDelivery } from '@/lib/alert-runner'
import { requireAdmin } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

/**
 * Alert delivery runner endpoint (Phase 5 slice 3).
 *
 * Authorized callers, either:
 * - a scheduler presenting the shared secret in `x-alert-run-secret`
 *   (env ALERT_RUN_SECRET, constant-time compared, fail-closed when unset), or
 * - a signed-in admin (manual "rulează acum" from Operațiuni).
 *
 * Designed for an external cron (see docs/alert-delivery.md): the OpenNext
 * Worker has no verified scheduled-handler wiring, so no wrangler cron
 * trigger is declared — a trigger without a handler would break deploys.
 * The run is idempotent (dedupeKey UNIQUE), so overlapping schedules are safe.
 */
export async function POST(request: NextRequest) {
  const provided = request.headers.get('x-alert-run-secret')
  const secretOk = secretMatches(provided, process.env.ALERT_RUN_SECRET)

  if (!secretOk) {
    const admin = await requireAdmin(request)
    if ('response' in admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  try {
    const report = await runAlertDelivery()
    return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Alert run error:', error)
    return NextResponse.json(
      { error: 'Verificarea alertelor a eșuat. Încearcă din nou.' },
      { status: 500 },
    )
  }
}
