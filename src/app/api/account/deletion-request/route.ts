import { NextRequest, NextResponse } from 'next/server'
import {
  DELETION_REQUEST_NOTICE,
  isMissingSchemaError,
  validateDeletionRequest,
  type DeletionRequestStatus,
} from '@/lib/data-export'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { hasResponse, requireAuthenticatedAccount } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MIGRATION_FILE = '20261231020000_account_deletion_requests.sql'

/**
 * Account deletion REQUEST (Phase 69). Request only: this route
 * records a row in account_deletion_requests (own-row RLS insert)
 * and deletes nothing — no account, profile or data removal happens
 * here. A database trigger audit-logs the request into
 * admin_audit_log. Manual review decides the outcome; retention /
 * legal holds may apply (stated in the response notice).
 *
 * Pre-migration the insert fails and the route answers 503 naming
 * the migration: the request is NOT saved and the response says so,
 * never a pretend success. One open (PENDING/IN_REVIEW) request per
 * account is enforced by a partial unique index; a duplicate answers
 * 409 with the existing state.
 */

interface DeletionRequestRow {
  id: string
  status: DeletionRequestStatus
  reason: string | null
  requested_at: string
  reviewed_at: string | null
}

const SELECT = 'id,status,reason,requested_at,reviewed_at'

export async function GET(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if (hasResponse(account)) return account.response

  const { data, error } = await account.client
    .from('account_deletion_requests')
    .select(SELECT)
    .eq('user_id', account.userId)
    .order('requested_at', { ascending: false })
    .limit(10)

  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        {
          error: 'Cererile de ștergere nu sunt încă active (migrare în așteptare). Nicio cerere nu a fost înregistrată.',
          code: 'migration_pending',
          migration: MIGRATION_FILE,
        },
        { status: 503, headers: NO_STORE },
      )
    }
    return NextResponse.json({ error: 'Nu am putut încărca cererile tale.' }, { status: 500, headers: NO_STORE })
  }

  return NextResponse.json(
    { requests: (data ?? []) as DeletionRequestRow[], notice: DELETION_REQUEST_NOTICE },
    { headers: NO_STORE },
  )
}

export async function POST(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if (hasResponse(account)) return account.response

  const limit = await checkGlobalRateLimit(request, {
    route: 'account-deletion-request',
    windowMs: 60 * 60_000,
    max: 5,
    onStoreFailure: 'memory',
    identity: account.userId,
  })
  if (limit.limited) {
    return rateLimitResponse(limit, 'Prea multe solicitări. Încearcă din nou mai târziu.')
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Cererea nu conține JSON valid.' }, { status: 400, headers: NO_STORE })
  }
  const input = (body ?? {}) as { confirmation?: unknown; reason?: unknown }
  const validation = validateDeletionRequest({ confirmation: input.confirmation, reason: input.reason })
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400, headers: NO_STORE })
  }

  const { data, error } = await account.client
    .from('account_deletion_requests')
    .insert({
      user_id: account.userId,
      email: account.email || null,
      reason: validation.reason,
      status: 'PENDING',
    })
    .select(SELECT)
    .single()

  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        {
          error:
            'Cererea NU a fost înregistrată: funcția nu este încă activă în baza de date (migrare în așteptare). Contul tău nu a fost modificat.',
          code: 'migration_pending',
          migration: MIGRATION_FILE,
        },
        { status: 503, headers: NO_STORE },
      )
    }
    if (error.code === '23505') {
      return NextResponse.json(
        {
          error: 'Ai deja o cerere de ștergere în curs de verificare. Nu este nevoie de una nouă.',
          code: 'already_pending',
        },
        { status: 409, headers: NO_STORE },
      )
    }
    return NextResponse.json(
      { error: 'Cererea nu a putut fi înregistrată. Contul tău nu a fost modificat; încearcă din nou.' },
      { status: 500, headers: NO_STORE },
    )
  }

  return NextResponse.json(
    {
      request: data as DeletionRequestRow,
      deleted: false,
      notice: DELETION_REQUEST_NOTICE,
    },
    { status: 201, headers: NO_STORE },
  )
}
