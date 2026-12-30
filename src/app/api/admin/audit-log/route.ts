import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireAdmin } from '@/lib/server-admin-auth'
import {
  AUDIT_COVERAGE_GAPS,
  AUDIT_CSV_MAX_ROWS,
  auditDateBounds,
  auditEntriesToCsv,
  auditPagination,
  escapeIlikePattern,
  isAuditTableMissingError,
  knownAuditActions,
  mapAdminAuditRow,
  mapDocumentAuditRow,
  parseAuditLogQuery,
  type AdminAuditLogRow,
  type AuditEntry,
  type AuditLogQuery,
  type DocumentAuditLogRow,
} from '@/lib/admin-audit-log'

/**
 * Admin audit log viewer (Phase 39). Admin-only via requireAdmin
 * (authenticated + active profile + is_admin_user RPC); RLS on both
 * tables is a second layer, never the only one.
 *
 * GET ?source=admin|document&actor=&action=&from=&to=&page=&pageSize=
 * GET same filters &format=csv  (filtered export, capped, see headers)
 *
 * Privacy: ip_address / user_agent are never selected; details pass
 * the allowlist in src/lib/admin-audit-log.ts.
 */

interface AuditFetchResult {
  entries: AuditEntry[]
  total: number
}

async function fetchAdminEntries(
  client: SupabaseClient,
  query: AuditLogQuery,
  rangeFrom: number,
  rangeTo: number,
): Promise<{ result: AuditFetchResult } | { error: { message: string } }> {
  const { gte, lt } = auditDateBounds(query)
  let builder = client
    .from('admin_audit_log')
    .select('id,action,entity,entity_id,actor,details,created_at', { count: 'exact' })
  if (query.actor) builder = builder.ilike('actor', `%${escapeIlikePattern(query.actor)}%`)
  if (query.action) builder = builder.eq('action', query.action)
  if (gte) builder = builder.gte('created_at', gte)
  if (lt) builder = builder.lt('created_at', lt)
  const { data, error, count } = await builder
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(rangeFrom, rangeTo)
  if (error) return { error }
  return {
    result: {
      entries: (data as unknown as AdminAuditLogRow[]).map(mapAdminAuditRow),
      total: count ?? 0,
    },
  }
}

async function fetchDocumentEntries(
  client: SupabaseClient,
  query: AuditLogQuery,
  rangeFrom: number,
  rangeTo: number,
): Promise<{ result: AuditFetchResult } | { error: { message: string } }> {
  const { gte, lt } = auditDateBounds(query)
  let builder = client
    .from('document_audit_log')
    // ip_address and user_agent deliberately not selected.
    .select('id,document_id,action,performed_by,performed_at,metadata', { count: 'exact' })
  if (query.actor) builder = builder.eq('performed_by', query.actor)
  if (query.action) builder = builder.eq('action', query.action)
  if (gte) builder = builder.gte('performed_at', gte)
  if (lt) builder = builder.lt('performed_at', lt)
  const { data, error, count } = await builder
    .order('performed_at', { ascending: false })
    .order('id', { ascending: false })
    .range(rangeFrom, rangeTo)
  if (error) return { error }
  return {
    result: {
      entries: (data as unknown as DocumentAuditLogRow[]).map(mapDocumentAuditRow),
      total: count ?? 0,
    },
  }
}

async function fetchEntries(
  client: SupabaseClient,
  query: AuditLogQuery,
  rangeFrom: number,
  rangeTo: number,
) {
  return query.source === 'admin'
    ? fetchAdminEntries(client, query, rangeFrom, rangeTo)
    : fetchDocumentEntries(client, query, rangeFrom, rangeTo)
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request)
  if ('response' in auth) return auth.response

  const parsed = parseAuditLogQuery(request.nextUrl.searchParams)
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }
  const query = parsed.query
  const isCsv = query.format === 'csv'
  const rangeFrom = isCsv ? 0 : (query.page - 1) * query.pageSize
  const rangeTo = isCsv
    ? AUDIT_CSV_MAX_ROWS - 1
    : rangeFrom + query.pageSize - 1

  const fetched = await fetchEntries(
    auth.client,
    query,
    rangeFrom,
    rangeTo,
  )
  if ('error' in fetched) {
    if (isAuditTableMissingError(query.source, fetched.error)) {
      return NextResponse.json(
        {
          error: query.source === 'admin'
            ? 'Tabelul admin_audit_log nu există încă în Supabase. Aplică migrarea Phase 39 (20261230050000_admin_audit_log_viewer.sql).'
            : 'Tabelul document_audit_log nu există încă în Supabase. Aplică migrarea 20260725190005_document_audit_log.sql.',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    console.error('Admin audit log read failed:', fetched.error.message)
    return NextResponse.json(
      { error: 'Jurnalul de audit nu a putut fi citit.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const { entries, total } = fetched.result

  if (isCsv) {
    const truncated = total > entries.length
    const date = new Date().toISOString().slice(0, 10)
    return new NextResponse(auditEntriesToCsv(entries), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="audit-${query.source}-${date}.csv"`,
        'Cache-Control': 'no-store',
        'X-Audit-Total': String(total),
        'X-Audit-Exported': String(entries.length),
        'X-Audit-Truncated': truncated ? 'true' : 'false',
      },
    })
  }

  return NextResponse.json(
    {
      source: query.source,
      filters: {
        actor: query.actor,
        action: query.action,
        from: query.from,
        to: query.to,
      },
      knownActions: knownAuditActions(query.source),
      entries,
      pagination: auditPagination(query.source, query.page, query.pageSize, total, entries.length),
      coverageGaps: AUDIT_COVERAGE_GAPS,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
