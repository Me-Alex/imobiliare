import { NextRequest, NextResponse } from 'next/server'
import { hasResponse, requireAdmin } from '@/lib/server-admin-auth'
import { moderationSignals } from '@/lib/moderation-signals'
import {
  isModerationSchemaMissingError,
  moderationTransition,
  validateReason,
} from '@/lib/listing-moderation'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MIGRATION_FILE = '20261231040000_listing_moderation.sql'
const SELECT =
  'id,property_id,reporter_id,category,details,status,previous_status,decision_reason,decided_at,appeal_reason,appealed_at,created_at,updated_at'

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function migrationPending() {
  return NextResponse.json(
    {
      error: 'Moderarea anunțurilor nu este încă activă în baza de date (migrare în așteptare). Nicio decizie nu a fost înregistrată.',
      code: 'migration_pending',
      migration: MIGRATION_FILE,
    },
    { status: 503, headers: NO_STORE },
  )
}

/**
 * Admin listing moderation (Phase 82). Human decisions only:
 * dismiss / takedown (reason required, unpublishes to ARCHIVED and
 * remembers previous_status) / restore (back to previous_status) /
 * reject_appeal. Every status change is audit-logged by trigger.
 * The property update runs first; if it fails the report is untouched,
 * so the queue never claims a takedown that did not happen.
 */
export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request)
  if (hasResponse(admin)) return admin.response
  const status = new URL(request.url).searchParams.get('status')
  let query = admin.client
    .from('listing_reports')
    .select(SELECT)
    .order('created_at', { ascending: false })
    .limit(100)
  if (status) query = query.eq('status', status)
  const { data, error } = await query
  if (error) {
    if (isModerationSchemaMissingError(error)) return migrationPending()
    return NextResponse.json({ error: 'Coada de moderare nu a putut fi încărcată.' }, { status: 500, headers: NO_STORE })
  }
  const reports = data ?? []
  const propertyIds = [...new Set(reports.map((report) => report.property_id))]
  const titles = new Map<string, { title: string; slug: string; status: string }>()
  if (propertyIds.length > 0) {
    const { data: properties } = await admin.client
      .from('properties')
      .select('id,title,slug,status')
      .in('id', propertyIds)
    for (const property of properties ?? []) {
      titles.set(property.id, { title: property.title, slug: property.slug, status: property.status })
    }
  }
  return NextResponse.json(
    {
      // Phase 97: repeat/duplicate signals over the fetched set
      // (basis: this capped queue load), for the human moderator.
      reports: reports.map((report) => ({
        ...report,
        propertyTitle: titles.get(report.property_id)?.title ?? null,
        propertySlug: titles.get(report.property_id)?.slug ?? null,
        propertyStatus: titles.get(report.property_id)?.status ?? null,
        signals: moderationSignals(report, reports),
      })),
    },
    { headers: NO_STORE },
  )
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdmin(request)
  if (hasResponse(admin)) return admin.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Cererea nu conține JSON valid.' }, { status: 400, headers: NO_STORE })
  }
  if (!isUuid(body.reportId)) {
    return NextResponse.json({ error: 'ID de raportare invalid.' }, { status: 400, headers: NO_STORE })
  }
  const action = typeof body.action === 'string' ? body.action : ''
  const reason = validateReason(body.reason, 'Motivul deciziei')
  if (!reason.ok) {
    return NextResponse.json({ error: reason.error }, { status: 400, headers: NO_STORE })
  }

  const { data: report, error: reportError } = await admin.client
    .from('listing_reports')
    .select(SELECT)
    .eq('id', body.reportId)
    .maybeSingle()
  if (reportError) {
    if (isModerationSchemaMissingError(reportError)) return migrationPending()
    return NextResponse.json({ error: 'Raportarea nu a putut fi încărcată.' }, { status: 500, headers: NO_STORE })
  }
  if (!report) {
    return NextResponse.json({ error: 'Raportarea nu a fost găsită.' }, { status: 404, headers: NO_STORE })
  }
  const transition = moderationTransition(report.status, action)
  if (!transition.ok) {
    return NextResponse.json({ error: transition.error }, { status: 409, headers: NO_STORE })
  }

  const { data: property, error: propertyError } = await admin.client
    .from('properties')
    .select('id,status')
    .eq('id', report.property_id)
    .maybeSingle()
  if (propertyError || !property) {
    return NextResponse.json({ error: 'Anunțul raportat nu a putut fi încărcat.' }, { status: 500, headers: NO_STORE })
  }

  // Property side first, so a failed takedown/restore leaves the
  // report exactly as it was.
  if (action === 'takedown') {
    const { error } = await admin.client
      .from('properties')
      .update({ status: 'ARCHIVED', moderation_taken_down_at: new Date().toISOString() })
      .eq('id', property.id)
    if (error) {
      if (isModerationSchemaMissingError(error)) return migrationPending()
      return NextResponse.json({ error: 'Anunțul nu a putut fi retras; raportarea rămâne deschisă.' }, { status: 500, headers: NO_STORE })
    }
  }
  if (action === 'restore') {
    const { error } = await admin.client
      .from('properties')
      .update({
        status: report.previous_status || 'PUBLISHED',
        moderation_taken_down_at: null,
      })
      .eq('id', property.id)
    if (error) {
      if (isModerationSchemaMissingError(error)) return migrationPending()
      return NextResponse.json({ error: 'Anunțul nu a putut fi republicat; contestația rămâne deschisă.' }, { status: 500, headers: NO_STORE })
    }
  }

  const { data, error } = await admin.client
    .from('listing_reports')
    .update({
      status: transition.next,
      decision_reason: reason.reason,
      decided_by: admin.userId,
      decided_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ...(action === 'takedown' ? { previous_status: property.status } : {}),
    })
    .eq('id', report.id)
    .eq('status', report.status)
    .select(SELECT)
    .maybeSingle()
  if (error || !data) {
    return NextResponse.json(
      {
        error: 'Decizia nu a putut fi înregistrată (starea s-a schimbat între timp?). Verifică anunțul și raportarea înainte de a reîncerca.',
      },
      { status: 409, headers: NO_STORE },
    )
  }
  return NextResponse.json({ report: data }, { headers: NO_STORE })
}
