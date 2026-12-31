import { NextRequest, NextResponse } from 'next/server'
import { requireAccountRole } from '@/lib/server-admin-auth'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { assessFreshness, isFreshnessSchemaMissingError } from '@/lib/listing-freshness'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MIGRATION_FILE = '20261231030000_listing_freshness.sql'

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

/**
 * Confirm-still-available (Phase 81). OWNER confirms own listings,
 * AGENT assigned ones, ADMIN any — the same ownership rule as the
 * trust-fields route, enforced server-side and again by properties
 * RLS through the caller's client. Confirmation only stamps
 * last_confirmed_at/by; it changes no price, status or content, and
 * it is a declaration by that person, not a platform verification.
 * Pre-migration: 503 migration_pending, nothing is pretended saved.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAccountRole(request, ['OWNER', 'AGENT', 'ADMIN'])
  if ('response' in auth) return auth.response

  const limit = await checkGlobalRateLimit(request, {
    route: 'listing-freshness-confirm',
    windowMs: 60 * 60_000,
    max: 60,
    onStoreFailure: 'memory',
    identity: auth.userId,
  })
  if (limit.limited) {
    return rateLimitResponse(limit, 'Prea multe confirmări. Încearcă din nou mai târziu.')
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Cererea nu conține JSON valid.' }, { status: 400, headers: NO_STORE })
  }
  if (!isUuid(body.propertyId)) {
    return NextResponse.json({ error: 'ID de anunț invalid.' }, { status: 400, headers: NO_STORE })
  }

  const { data: property, error: propertyError } = await auth.client
    .from('properties')
    .select('id,owner_id,agent_id,status')
    .eq('id', body.propertyId)
    .maybeSingle()
  if (propertyError) {
    return NextResponse.json({ error: 'Anunțul nu a putut fi încărcat.' }, { status: 500, headers: NO_STORE })
  }
  if (!property) {
    return NextResponse.json({ error: 'Anunțul nu a fost găsit.' }, { status: 404, headers: NO_STORE })
  }
  const ownsListing = auth.role === 'ADMIN'
    || (auth.role === 'OWNER' && property.owner_id === auth.userId)
    || (auth.role === 'AGENT' && property.agent_id === auth.userId)
  if (!ownsListing) {
    return NextResponse.json(
      { error: 'Poți confirma disponibilitatea doar pentru anunțurile tale.' },
      { status: 403, headers: NO_STORE },
    )
  }
  if (property.status !== 'PUBLISHED') {
    return NextResponse.json(
      { error: 'Doar un anunț publicat poate fi confirmat ca disponibil.' },
      { status: 409, headers: NO_STORE },
    )
  }

  const confirmedAt = new Date().toISOString()
  const { data, error } = await auth.client
    .from('properties')
    .update({ last_confirmed_at: confirmedAt, last_confirmed_by: auth.userId })
    .eq('id', body.propertyId)
    .select('id,last_confirmed_at')
    .single()

  if (error && isFreshnessSchemaMissingError(error)) {
    return NextResponse.json(
      {
        error: 'Confirmarea NU a fost înregistrată: funcția nu este încă activă în baza de date (migrare în așteptare).',
        code: 'migration_pending',
        migration: MIGRATION_FILE,
      },
      { status: 503, headers: NO_STORE },
    )
  }
  if (error || !data) {
    return NextResponse.json(
      { error: 'Confirmarea nu a putut fi înregistrată. Încearcă din nou.' },
      { status: 500, headers: NO_STORE },
    )
  }

  return NextResponse.json(
    {
      ok: true,
      propertyId: data.id,
      lastConfirmedAt: data.last_confirmed_at,
      freshness: assessFreshness({ lastConfirmedAt: data.last_confirmed_at }),
      notice: 'Confirmarea este declarația ta, înregistrată cu data și ora; nu este o verificare a platformei.',
    },
    { headers: NO_STORE },
  )
}
