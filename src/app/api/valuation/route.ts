import { NextRequest, NextResponse } from 'next/server'
import { checkGlobalRateLimit, rateLimitUnavailableResponse } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { estimateValuation } from '@/lib/valuation'

/**
 * Comparable-based valuation (Phase 7 slice 3).
 *
 * Previously this route asked a language model to invent an estimate,
 * a market trend and three comparable properties, falling back to a
 * hardcoded 2.200 €/m² when the model failed. It now computes the
 * estimate from real published listings (see src/lib/valuation.ts) and
 * returns an explicit insufficient-data state when the comparable
 * sample is too small. No AI provider is involved.
 */

/** Bounded catalogue load; the sample size is reported in the result. */
const CATALOGUE_LIMIT = 500

export async function POST(request: NextRequest) {
  const limit = await checkGlobalRateLimit(request, {
    route: 'valuation', windowMs: 60_000, max: 8, onStoreFailure: 'closed',
  })
  if (limit.store === 'unavailable') return rateLimitUnavailableResponse()
  if (limit.limited) {
    return rateLimitResponse(limit, 'Prea multe solicitări. Te rog să încerci din nou peste un minut.')
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Corp de cerere invalid.' }, { status: 400 })
  }

  const type = typeof body.type === 'string' ? body.type.trim() : ''
  const transaction = typeof body.transaction === 'string' ? body.transaction.trim() : ''
  const zone = typeof body.zone === 'string' ? body.zone.trim() : ''
  const sector = typeof body.sector === 'string' && body.sector.trim() ? body.sector.trim() : null
  const areaSqm = Number(body.areaSqm)
  const rooms = Number(body.rooms)
  const floor = body.floor === null || body.floor === undefined || body.floor === ''
    ? null
    : Number(body.floor)
  const yearBuilt = body.yearBuilt === null || body.yearBuilt === undefined || body.yearBuilt === ''
    ? null
    : Number(body.yearBuilt)
  const condition = typeof body.condition === 'string' && body.condition.trim()
    ? body.condition.trim()
    : null

  if (!type || !transaction || !zone) {
    return NextResponse.json(
      { error: 'Câmpuri obligatorii lipsă: tip, tranzacție, zonă, suprafață, camere.' },
      { status: 400 },
    )
  }
  if (!Number.isFinite(areaSqm) || areaSqm < 1 || areaSqm > 10_000) {
    return NextResponse.json(
      { error: 'Suprafața trebuie să fie între 1 și 10.000 m².' },
      { status: 422 },
    )
  }
  if (!Number.isFinite(rooms) || rooms < 0 || rooms > 50) {
    return NextResponse.json(
      { error: 'Numărul de camere trebuie să fie între 0 și 50.' },
      { status: 422 },
    )
  }
  if (floor !== null && (!Number.isFinite(floor) || floor < -2 || floor > 50)) {
    return NextResponse.json({ error: 'Etaj invalid.' }, { status: 422 })
  }
  if (yearBuilt !== null && (!Number.isFinite(yearBuilt) || yearBuilt < 1800 || yearBuilt > 2100)) {
    return NextResponse.json({ error: 'An de construcție invalid.' }, { status: 422 })
  }

  const catalogue = await getPublishedPropertiesServer(CATALOGUE_LIMIT)
  const result = estimateValuation(catalogue.properties, {
    type,
    transaction,
    zone,
    sector,
    areaSqm,
    rooms,
    floor,
    yearBuilt,
    condition,
  })

  return NextResponse.json({
    ...result,
    catalogueSize: catalogue.properties.length,
    catalogueIsDemo: catalogue.isDemo,
  })
}
