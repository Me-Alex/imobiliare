import { NextRequest, NextResponse } from 'next/server'
import { hasResponse, requireAuthenticatedAccount } from '@/lib/server-admin-auth'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { quotaExceededMessage } from '@/lib/account-quotas'
import { rateLimitResponse } from '@/lib/rate-limit'
import {
  isModerationSchemaMissingError,
  validateReason,
  validateReport,
} from '@/lib/listing-moderation'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MIGRATION_FILE = '20261231040000_listing_moderation.sql'
const SELECT =
  'id,property_id,reporter_id,category,details,status,decision_reason,appeal_reason,appealed_at,created_at,updated_at'

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function migrationPending() {
  return NextResponse.json(
    {
      error: 'Raportarea NU a fost înregistrată: moderarea nu este încă activă în baza de date (migrare în așteptare).',
      code: 'migration_pending',
      migration: MIGRATION_FILE,
    },
    { status: 503, headers: NO_STORE },
  )
}

/**
 * Report-a-listing + appeal (Phase 82). Authenticated only — reports
 * are attributable claims, not anonymous flags, and one open report
 * per reporter/listing is enforced in the database. GET returns the
 * caller's own reports plus reports about listings they own/manage
 * (RLS decides both). PATCH appeals a takedown through the
 * appeal_listing_report RPC (owner/agent + ACTIONED enforced in SQL).
 * No automated action follows a report: an admin decides.
 */
export async function GET(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if (hasResponse(account)) return account.response
  const { data, error } = await account.client
    .from('listing_reports')
    .select(SELECT)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) {
    if (isModerationSchemaMissingError(error)) return migrationPending()
    return NextResponse.json({ error: 'Raportările nu au putut fi încărcate.' }, { status: 500, headers: NO_STORE })
  }
  return NextResponse.json({ reports: data ?? [] }, { headers: NO_STORE })
}

export async function POST(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if (hasResponse(account)) return account.response

  const limit = await checkGlobalRateLimit(request, {
    route: 'listing-report',
    windowMs: 60 * 60_000,
    max: 10,
    onStoreFailure: 'memory',
    identity: account.userId,
  })
  if (limit.limited) return rateLimitResponse(limit, quotaExceededMessage('listing-report'))

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Cererea nu conține JSON valid.' }, { status: 400, headers: NO_STORE })
  }
  if (!isUuid(body.propertyId)) {
    return NextResponse.json({ error: 'ID de anunț invalid.' }, { status: 400, headers: NO_STORE })
  }
  const validation = validateReport({ category: body.category, details: body.details })
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400, headers: NO_STORE })
  }

  const { data: property, error: propertyError } = await account.client
    .from('properties')
    .select('id,owner_id,agent_id,status')
    .eq('id', body.propertyId)
    .maybeSingle()
  if (propertyError) {
    return NextResponse.json({ error: 'Anunțul nu a putut fi verificat.' }, { status: 500, headers: NO_STORE })
  }
  if (!property || property.status !== 'PUBLISHED') {
    return NextResponse.json({ error: 'Anunțul nu este publicat, deci nu poate fi raportat.' }, { status: 404, headers: NO_STORE })
  }
  if (property.owner_id === account.userId || property.agent_id === account.userId) {
    return NextResponse.json(
      { error: 'Nu îți poți raporta propriul anunț; editează-l sau arhivează-l din cont.' },
      { status: 409, headers: NO_STORE },
    )
  }

  const { data, error } = await account.client
    .from('listing_reports')
    .insert({
      property_id: body.propertyId,
      reporter_id: account.userId,
      category: validation.value.category,
      details: validation.value.details,
      status: 'OPEN',
    })
    .select(SELECT)
    .single()
  if (error) {
    if (isModerationSchemaMissingError(error)) return migrationPending()
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Ai deja o raportare deschisă pentru acest anunț.', code: 'already_reported' },
        { status: 409, headers: NO_STORE },
      )
    }
    return NextResponse.json({ error: 'Raportarea nu a putut fi înregistrată.' }, { status: 500, headers: NO_STORE })
  }
  return NextResponse.json(
    {
      report: data,
      notice: 'Raportarea a fost înregistrată pentru verificare umană. Anunțul rămâne publicat până la o decizie a administratorului; nu există o retragere automată.',
    },
    { status: 201, headers: NO_STORE },
  )
}

export async function PATCH(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if (hasResponse(account)) return account.response

  const limit = await checkGlobalRateLimit(request, {
    route: 'listing-report-appeal',
    windowMs: 60 * 60_000,
    max: 10,
    onStoreFailure: 'memory',
    identity: account.userId,
  })
  if (limit.limited) return rateLimitResponse(limit, quotaExceededMessage('listing-report-appeal'))

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Cererea nu conține JSON valid.' }, { status: 400, headers: NO_STORE })
  }
  if (!isUuid(body.reportId)) {
    return NextResponse.json({ error: 'ID de raportare invalid.' }, { status: 400, headers: NO_STORE })
  }
  const reason = validateReason(body.reason, 'Motivul contestației')
  if (!reason.ok) {
    return NextResponse.json({ error: reason.error }, { status: 400, headers: NO_STORE })
  }

  const { data, error } = await account.client.rpc('appeal_listing_report', {
    p_report_id: body.reportId,
    p_reason: reason.reason,
  })
  if (error) {
    if (isModerationSchemaMissingError(error)) return migrationPending()
    if (/not_appealable/.test(error.message)) {
      return NextResponse.json(
        { error: 'Această raportare nu poate fi contestată din starea curentă (doar un anunț retras).' },
        { status: 409, headers: NO_STORE },
      )
    }
    if (/report_not_found_or_not_yours/.test(error.message)) {
      return NextResponse.json(
        { error: 'Raportarea nu există sau anunțul nu este al tău.' },
        { status: 404, headers: NO_STORE },
      )
    }
    return NextResponse.json({ error: 'Contestația nu a putut fi înregistrată.' }, { status: 500, headers: NO_STORE })
  }
  const report = Array.isArray(data) ? data[0] : data
  return NextResponse.json(
    {
      report,
      notice: 'Contestația a fost înregistrată. Anunțul rămâne retras până la decizia administratorului.',
    },
    { headers: NO_STORE },
  )
}
