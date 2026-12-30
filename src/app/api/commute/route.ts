import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  buildOsrmTableUrl, parseOsrmTable, COMMUTE_MAX_ORIGINS, type CommuteResult,
} from '@/lib/commute'
import { checkGlobalRateLimit, rateLimitUnavailableResponse } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Driving commute times (Phase 7). Server-side OSRM table call so the
 * public demo's fair-use rules can be honoured centrally: identifying
 * User-Agent, <=1 upstream request/second per isolate, 6h cache, batch
 * cap. Demo server = reasonable non-commercial use, no guarantees;
 * production must set OSRM_API_URL to a self-hosted/commercial endpoint
 * (docs/commute.md). Driving only — demo foot/bike are car aliases.
 *
 * Phase 58: an optional second destination is a second column of the same
 * OSRM table call, so cap/cache/rate-limit/fair-use cost is identical to
 * the single-destination request. Response keeps `results` (destination 1)
 * and adds `results2` only when a second destination was sent.
 */

const pointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})
const requestSchema = z.object({
  destination: pointSchema,
  destination2: pointSchema.nullable().optional(),
  origins: z.array(pointSchema.extend({ id: z.string().min(1).max(80) }))
    .min(1).max(COMMUTE_MAX_ORIGINS),
})

const OSRM_BASE_URL = process.env.OSRM_API_URL || 'https://router.project-osrm.org'
const CACHE_TTL_MS = 6 * 60 * 60 * 1_000
const cache = new Map<string, { expiresAt: number; results: CommuteResult[]; results2: CommuteResult[] | null }>()
let nextAllowedRequestAt = 0

function cacheKey(
  destination: { lat: number; lng: number },
  destination2: { lat: number; lng: number } | null,
  origins: { id: string; lat: number; lng: number }[],
): string {
  const round = (n: number) => Math.round(n * 1e4) / 1e4
  const point = (p: { lat: number; lng: number }) => `${round(p.lat)},${round(p.lng)}`
  return `${point(destination)}|${destination2 ? point(destination2) : '-'}|`
    + origins.map((o) => `${o.id}:${point(o)}`).join(';')
}

export async function POST(request: NextRequest) {
  let body: unknown
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Cererea nu conține date valide.' }, { status: 400 })
  }
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Destinație sau anunțuri invalide.' }, { status: 422 })
  }
  const { destination, origins } = parsed.data
  const destination2 = parsed.data.destination2 ?? null

  const key = cacheKey(destination, destination2, origins)
  const cached = cache.get(key)
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({
      ok: true, cached: true, mode: 'driving', results: cached.results,
      ...(cached.results2 ? { results2: cached.results2 } : {}),
    })
  }

  const limit = await checkGlobalRateLimit(request, {
    route: 'commute', windowMs: 60_000, max: 20, onStoreFailure: 'closed',
  })
  if (limit.store === 'unavailable') return rateLimitUnavailableResponse()
  if (limit.limited) {
    return rateLimitResponse(limit, 'Prea multe calcule de timp de drum. Încearcă din nou peste un minut.')
  }

  const now = Date.now()
  if (now < nextAllowedRequestAt) {
    return NextResponse.json(
      { error: 'Așteaptă o secundă înainte de un nou calcul.' },
      { status: 429, headers: { 'Retry-After': '1' } },
    )
  }
  nextAllowedRequestAt = now + 1_100

  try {
    const response = await fetch(buildOsrmTableUrl(OSRM_BASE_URL, origins, destination, destination2), {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'HQS-Imobiliare/1.0 (+https://hqs-imobiliare.floreaalexandru2002.workers.dev; contact: contact@hqsimobiliare.ro)',
      },
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`OSRM responded with ${response.status}`)
    const table = await response.json()
    const results = parseOsrmTable(table, origins, 0)
    const results2 = destination2 ? parseOsrmTable(table, origins, 1) : null
    if (!results || (destination2 && !results2)) throw new Error('OSRM table response not usable')
    cache.set(key, { expiresAt: now + CACHE_TTL_MS, results, results2 })
    return NextResponse.json({
      ok: true, cached: false, mode: 'driving', results,
      ...(results2 ? { results2 } : {}),
    })
  } catch (error) {
    console.error('[commute] OSRM lookup failed:', error)
    return NextResponse.json(
      { error: 'Timpii de drum nu sunt disponibili momentan. Lista rămâne utilizabilă fără acest filtru.' },
      { status: 503 },
    )
  }
}
