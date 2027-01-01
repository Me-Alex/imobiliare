import { NextRequest, NextResponse } from 'next/server'
import { hasResponse, requireAdmin } from '@/lib/server-admin-auth'
import {
  DUPLICATE_MERGE_MIGRATION,
  duplicateMergeErrorMapping,
  duplicateMergeSummaryLines,
  isDuplicateMergeSchemaMissingError,
  parseDuplicateMergeResult,
  validateDuplicateMergeRequest,
} from '@/lib/duplicate-merge'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * Admin duplicate merge execution (Phase 117). Dry-run by default:
 * the same RPC validates and counts without writing. Execution
 * requires an explicit reason, archives (never deletes) the
 * duplicate, moves favorites/leads/viewings/offers/photos to the
 * canonical listing and audit-logs counts only. Idempotent for the
 * same pair. Pre-migration: 503 migration_pending, nothing merged.
 */
export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request)
  if (hasResponse(admin)) return admin.response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Cererea nu conține JSON valid.' }, { status: 400, headers: NO_STORE })
  }
  const validation = validateDuplicateMergeRequest(body)
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400, headers: NO_STORE })
  }
  const { canonicalId, duplicateId, reason, dryRun } = validation.request

  const { data, error } = await admin.client.rpc('merge_duplicate_property', {
    p_canonical_id: canonicalId,
    p_duplicate_id: duplicateId,
    p_reason: reason || null,
    p_dry_run: dryRun,
  })
  if (error) {
    if (isDuplicateMergeSchemaMissingError(error)) {
      return NextResponse.json(
        {
          error: 'Fuziunea duplicatelor nu este încă activă în baza de date (migrare în așteptare). Nimic nu a fost fuzionat.',
          code: 'migration_pending',
          migration: DUPLICATE_MERGE_MIGRATION,
        },
        { status: 503, headers: NO_STORE },
      )
    }
    const mapped = duplicateMergeErrorMapping(error.message ?? '')
    if (mapped) {
      return NextResponse.json({ error: mapped.error }, { status: mapped.status, headers: NO_STORE })
    }
    return NextResponse.json(
      { error: 'Fuziunea nu a putut fi procesată. Verifică ambele anunțuri înainte de a reîncerca.' },
      { status: 500, headers: NO_STORE },
    )
  }
  const result = parseDuplicateMergeResult(data)
  if (!result) {
    return NextResponse.json(
      { error: 'Răspuns neașteptat de la baza de date; verifică anunțurile înainte de a reîncerca.' },
      { status: 500, headers: NO_STORE },
    )
  }
  return NextResponse.json(
    { result, summary: duplicateMergeSummaryLines(result) },
    { headers: NO_STORE },
  )
}
