import { NextRequest, NextResponse } from 'next/server'
import { requireAccountRole } from '@/lib/server-admin-auth'
import {
  isTrustSchemaMissingError,
  TRUST_SELECT_COLUMNS,
  trustFieldsFromSupabaseRow,
  trustFieldsToSupabaseRow,
  validateTrustFields,
} from '@/lib/trust-fields'

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

/**
 * Owner/agent write path for declared listing trust fields (Phase 5).
 *
 * Enforcement is layered, server-side at every step:
 * - bearer token + account role (OWNER/AGENT/ADMIN) via requireAccountRole;
 * - ownership: owners edit only own listings, agents only assigned ones;
 * - validateTrustFields rejects verification fields outright — only the
 *   admin REVIEW_TRUST action may set verified/rejected + date;
 * - the update runs through the caller's Supabase client, so RLS and the
 *   protect_property_trust_verification trigger apply as a second wall
 *   (including resetting verification when declared values change).
 *
 * Pre-migration (trust columns absent) this answers 503 with a clear
 * message instead of pretending the values were saved.
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireAccountRole(request, ['OWNER', 'AGENT', 'ADMIN'])
  if ('response' in auth) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const propertyId = body.propertyId
  if (!isUuid(propertyId)) {
    return NextResponse.json({ error: 'Invalid property id' }, { status: 400 })
  }

  const validation = validateTrustFields(body.trust)
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.errors[0], errors: validation.errors },
      { status: 400 },
    )
  }

  const { data: property, error: propertyError } = await auth.client
    .from('properties')
    .select('id,owner_id,agent_id')
    .eq('id', propertyId)
    .maybeSingle()
  if (propertyError) return NextResponse.json({ error: propertyError.message }, { status: 500 })
  if (!property) return NextResponse.json({ error: 'Property not found' }, { status: 404 })

  const ownsListing = auth.role === 'ADMIN'
    || (auth.role === 'OWNER' && property.owner_id === auth.userId)
    || (auth.role === 'AGENT' && property.agent_id === auth.userId)
  if (!ownsListing) {
    return NextResponse.json(
      { error: 'Poți edita datele de transparență doar pentru anunțurile tale.' },
      { status: 403 },
    )
  }

  const { data, error } = await auth.client
    .from('properties')
    .update({
      ...trustFieldsToSupabaseRow(validation.value),
      updated_at: new Date().toISOString(),
    })
    .eq('id', propertyId)
    .select(`id,${TRUST_SELECT_COLUMNS.join(',')}`)
    .single()

  if (error && isTrustSchemaMissingError(error)) {
    return NextResponse.json(
      {
        error: 'Datele de transparență nu pot fi salvate încă: migrările de transparență (Phase 5 + Phase 21 + Phase 31) nu sunt aplicate în Supabase.',
        code: 'trust_schema_unavailable',
      },
      { status: 503 },
    )
  }
  if (error || !data) {
    return NextResponse.json({ error: error?.message || 'Trust update failed' }, { status: 500 })
  }

  return NextResponse.json({
    ok: true,
    trust: trustFieldsFromSupabaseRow(data as unknown as Record<string, unknown>),
  })
}
