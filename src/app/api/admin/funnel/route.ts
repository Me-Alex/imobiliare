import { NextRequest, NextResponse } from 'next/server'
import { FUNNEL_BASIS, summarizeFunnel } from '@/lib/funnel-analytics'
import { readFunnelSummary } from '@/lib/funnel-store'
import { requireAdmin } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

/**
 * Admin funnel view data (Phase 87). Admin only. Returns aggregate
 * counts with explicit denominators and the basis statement; when D1
 * storage is unavailable counts are null, never fabricated zeros.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request)
  if ('response' in auth) return auth.response
  const summary = await readFunnelSummary()
  return NextResponse.json(
    {
      state: summary.state,
      windowDays: summary.windowDays,
      basis: FUNNEL_BASIS,
      steps: summarizeFunnel(summary.counts),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
