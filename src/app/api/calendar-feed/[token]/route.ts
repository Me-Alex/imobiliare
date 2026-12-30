import { NextRequest, NextResponse } from 'next/server'

import {
  buildCalendarFeedIcs,
  hashCalendarFeedToken,
  isCalendarFeedTokenFormat,
  type CalendarFeedEvent,
} from '@/lib/calendar-feed'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { supabase } from '@/lib/supabase'
import { isAvailabilityMissingError } from '@/lib/viewing-availability'

export const dynamic = 'force-dynamic'

interface CalendarFeedRpcRow {
  agent_name?: string
  events?: Array<{
    id: string
    property_title: string | null
    start_at: string
    end_at: string
    status: string
    location: string | null
    updated_at: string | null
  }> | null
}

/**
 * Agent calendar feed (Phase 35). The token in the path is the only
 * credential — calendar apps cannot send auth headers — so it is
 * high-entropy, stored only as a SHA-256 hash, revocable, and this
 * route is rate-limited. Unknown, malformed and revoked tokens all
 * answer the same 404 (no oracle). Read-only pull feed: nothing here
 * writes back, and the RPC returns property/status/address only,
 * never client contact data.
 *
 * Pre-migration (20261230020000 not applied) the RPC is missing and
 * the feed honestly answers 503 instead of an empty calendar that
 * would look like "no viewings".
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const limit = await checkGlobalRateLimit(request, {
    route: 'calendar-feed', windowMs: 3600_000, max: 120, onStoreFailure: 'memory',
  })
  if (limit.limited) {
    return rateLimitResponse(limit, 'Prea multe cereri. Încearcă mai târziu.')
  }

  const { token } = await params
  if (!isCalendarFeedTokenFormat(token)) {
    return new NextResponse('Not found', { status: 404 })
  }

  const tokenHash = await hashCalendarFeedToken(token)
  const { data, error } = await supabase.rpc('agent_calendar_feed', {
    p_token_hash: tokenHash,
  })
  if (error) {
    if (isAvailabilityMissingError(error) || /agent_calendar_feed/.test(error.message ?? '')) {
      return new NextResponse('Calendar feed is not activated yet.', { status: 503 })
    }
    return new NextResponse('Calendar feed unavailable.', { status: 503 })
  }
  if (!data) {
    return new NextResponse('Not found', { status: 404 })
  }

  const row = data as CalendarFeedRpcRow
  const events: CalendarFeedEvent[] = (row.events ?? []).map((event) => ({
    id: event.id,
    propertyTitle: event.property_title?.trim() || 'Proprietate',
    startAt: event.start_at,
    endAt: event.end_at,
    status: event.status,
    location: event.location,
    updatedAt: event.updated_at,
  }))
  const { ics } = buildCalendarFeedIcs(events, {
    agentName: row.agent_name?.trim() || 'Agent HQS',
  })

  return new NextResponse(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="vizionari-hqs.ics"',
      // Bearer-token content: never shared caches, calendar apps
      // re-fetch on their own schedule regardless.
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
