import { NextRequest, NextResponse } from 'next/server'
import {
  EXPORT_ROW_LIMIT,
  buildExportManifest,
  isMissingSchemaError,
  sanitizeExportRows,
  type ExportSectionKey,
  type ExportSectionResult,
} from '@/lib/data-export'
import { getSafeDb } from '@/lib/edge-db'
import { checkGlobalRateLimit } from '@/lib/global-rate-limit'
import { rateLimitResponse } from '@/lib/rate-limit'
import { hasResponse, requireAuthenticatedAccount, type AuthenticatedAccount } from '@/lib/server-admin-auth'

export const dynamic = 'force-dynamic'

/**
 * GDPR data export (Phase 69): JSON download of the authenticated
 * user's OWN data only.
 *
 * - Authenticated via requireAuthenticatedAccount; every Supabase
 *   query runs on the caller's client (RLS applies) AND carries an
 *   explicit ownership filter. No service-role client anywhere.
 * - Deal messages: only messages the user sent. Offers: only offers
 *   the user created, without client name/email. Viewings: only
 *   viewings the user booked as client. Agent CRM/leads (other
 *   people's data) are excluded and named in the manifest.
 * - API keys/webhooks: metadata only (same selects as the management
 *   routes); sanitizeExportRows strips secret-shaped fields again.
 * - A failed or pre-migration section is `unavailable`/`partial` in
 *   the manifest, never silently empty-as-complete.
 * - Rate-limited per account (5/hour, global D1 counter with memory
 *   fallback; export is the user's own data, so a limiter outage
 *   degrades to the per-isolate cap instead of blocking the right).
 */

interface QueryError {
  code?: string
  message?: string
}

interface SectionOutcome {
  rows: unknown[]
  partialNote?: string
}

class SectionFailure extends Error {
  readonly missingSchema: boolean
  constructor(error: QueryError) {
    super(error.message ?? 'query failed')
    this.missingSchema = isMissingSchemaError(error)
  }
}

function rowsOrThrow(data: unknown, error: QueryError | null): Record<string, unknown>[] {
  if (error) throw new SectionFailure(error)
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : []
}

type Client = AuthenticatedAccount['client']

async function collectSections(
  account: AuthenticatedAccount,
): Promise<{ data: Record<string, unknown>; results: ExportSectionResult[] }> {
  const client: Client = account.client
  const userId = account.userId
  const data: Record<string, unknown> = {}
  const results: ExportSectionResult[] = []

  async function section(key: ExportSectionKey, run: () => Promise<SectionOutcome>): Promise<void> {
    try {
      const outcome = await run()
      const truncated = outcome.rows.length >= EXPORT_ROW_LIMIT
      data[key] = sanitizeExportRows(outcome.rows)
      const notes = [
        outcome.partialNote,
        truncated ? `Limitat la primele ${EXPORT_ROW_LIMIT} înregistrări.` : undefined,
      ].filter(Boolean)
      results.push({
        key,
        status: notes.length > 0 ? 'partial' : 'ok',
        count: outcome.rows.length,
        ...(notes.length > 0 ? { note: notes.join(' ') } : {}),
      })
    } catch (error) {
      const missing = error instanceof SectionFailure && error.missingSchema
      data[key] = []
      results.push({
        key,
        status: 'unavailable',
        count: 0,
        note: missing
          ? 'Indisponibil: tabelul sau coloanele nu sunt încă migrate în baza de date.'
          : 'Indisponibil: colectarea acestei secțiuni a eșuat.',
      })
    }
  }

  const list = (
    table: string,
    select: string,
    column: string,
    orderColumn = 'created_at',
  ): Promise<SectionOutcome> =>
    (async () => {
      const { data: rows, error } = await client
        .from(table)
        .select(select)
        .eq(column, userId)
        .order(orderColumn, { ascending: false })
        .limit(EXPORT_ROW_LIMIT)
      return { rows: rowsOrThrow(rows, error) }
    })()

  await section('profile', async () => {
    const base =
      'id,email,name,full_name,phone,bio,avatar_url,company_name,license_number,role,is_active,notification_preferences,display_preferences,created_at,updated_at'
    const extended = await client.from('profiles').select(`${base},public_profile,public_slug`).eq('id', userId).maybeSingle()
    if (!extended.error) return { rows: extended.data ? [extended.data] : [] }
    if (!isMissingSchemaError(extended.error)) throw new SectionFailure(extended.error)
    const fallback = await client.from('profiles').select(base).eq('id', userId).maybeSingle()
    return {
      rows: fallback.data ? [fallback.data] : [],
      partialNote: 'Coloanele profilului public nu sunt încă migrate.',
    }
  })

  await section('favorites', async () => {
    const meta = await client
      .from('client_favorites')
      .select('property_id,shortlist_status,shortlist_note,saved_price,saved_currency,saved_at,meta_updated_at,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(EXPORT_ROW_LIMIT)
    if (!meta.error) return { rows: rowsOrThrow(meta.data, null) }
    if (!isMissingSchemaError(meta.error)) throw new SectionFailure(meta.error)
    const basic = await client
      .from('client_favorites')
      .select('property_id,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(EXPORT_ROW_LIMIT)
    return {
      rows: rowsOrThrow(basic.data, basic.error),
      partialNote: 'Metadatele listei scurte nu sunt încă migrate; doar proprietățile favorite sunt incluse.',
    }
  })

  await section('savedSearches', async () => {
    const full = await client
      .from('saved_searches')
      .select('id,name,filters,alert_preference,folder,tags,last_checked_at,created_at,updated_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(EXPORT_ROW_LIMIT)
    if (!full.error) return { rows: rowsOrThrow(full.data, null) }
    if (!isMissingSchemaError(full.error)) throw new SectionFailure(full.error)
    const legacy = await client
      .from('saved_searches')
      .select('id,name,filters,last_checked_at,created_at,updated_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(EXPORT_ROW_LIMIT)
    return {
      rows: rowsOrThrow(legacy.data, legacy.error),
      partialNote: 'Preferințele de alertă și organizarea căutărilor nu sunt încă migrate.',
    }
  })

  await section('notificationPreferences', async () => {
    const { data: row, error } = await client
      .from('notification_preferences')
      .select('email_reminders,sms_reminders,whatsapp_notifications,reminder_hours_before,created_at,updated_at')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw new SectionFailure(error)
    return { rows: row ? [row] : [] }
  })

  await section('tenantProfile', async () => {
    // The share-token hash is deliberately not selected.
    const { data: row, error } = await client
      .from('tenant_profiles')
      .select(
        'intro,household_size,has_pets,smoking,employment_status,occupation,income_band,monthly_budget_max,budget_currency,move_in_date,lease_term_months,preferred_zones,references_note,share_enabled,shared_fields,share_expires_at,created_at,updated_at',
      )
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw new SectionFailure(error)
    return { rows: row ? [row] : [] }
  })

  await section('viewings', () =>
    list('appointments', 'id,property_id,property_title,status,start_at,requested_at,created_at', 'client_id', 'requested_at'),
  )

  await section('offers', () =>
    list(
      'property_offers',
      'id,deal_id,property_id,property_title,offer_kind,status,list_price,offer_price,currency,submitted_at,expires_at,notes,created_at,updated_at',
      'created_by',
    ),
  )

  await section('dealMessages', () =>
    list('deal_messages', 'id,deal_id,sender_role,body,created_at', 'sender_id'),
  )

  await section('ownListings', () =>
    list(
      'properties',
      'id,title,slug,status,type,transaction_type,city,zone,price,currency,created_at,updated_at',
      'owner_id',
    ),
  )

  await section('documents', () =>
    list(
      'client_documents',
      'id,appointment_id,property_id,title,type,status,visibility,file_name,mime_type,byte_size,version,created_at,locked_at,signed_at,retention_until',
      'user_id',
    ),
  )

  await section('agentReviews', () =>
    list('agent_reviews', 'id,appointment_id,agent_id,rating,body,reviewer_display_name,status,created_at,updated_at', 'reviewer_id'),
  )

  await section('apiKeys', () =>
    list('agent_api_keys', 'id,name,key_prefix,scopes,expires_at,revoked_at,last_used_at,created_at', 'agent_id'),
  )

  await section('webhooks', () =>
    list('agent_webhooks', 'id,name,url,events,is_active,created_at,updated_at', 'agent_id'),
  )

  await section('notifications', async () => {
    const db = await getSafeDb()
    if (!db || !account.email) {
      throw new SectionFailure({ message: 'notifications store unavailable' })
    }
    interface NotificationRow {
      id: string
      kind: string
      title: string
      message: string
      propertySlug: string | null
      readAt: Date | string | null
      createdAt: Date | string
    }
    const rows = (await db.alertNotification.findMany({
      where: { email: account.email },
      orderBy: { createdAt: 'desc' },
      take: EXPORT_ROW_LIMIT,
    })) as NotificationRow[]
    return {
      rows: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        message: row.message,
        propertySlug: row.propertySlug,
        readAt: row.readAt instanceof Date ? row.readAt.toISOString() : row.readAt,
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
      })),
    }
  })

  await section('deletionRequests', () =>
    list('account_deletion_requests', 'id,status,reason,requested_at,reviewed_at', 'user_id', 'requested_at'),
  )

  return { data, results }
}

export async function GET(request: NextRequest) {
  const account = await requireAuthenticatedAccount(request)
  if (hasResponse(account)) return account.response

  const limit = await checkGlobalRateLimit(request, {
    route: 'account-data-export',
    windowMs: 60 * 60_000,
    max: 5,
    onStoreFailure: 'memory',
    identity: account.userId,
  })
  if (limit.limited) {
    return rateLimitResponse(limit, 'Ai generat deja mai multe exporturi în ultima oră. Încearcă din nou mai târziu.')
  }

  const generatedAt = new Date().toISOString()
  const { data, results } = await collectSections(account)
  const manifest = buildExportManifest(results, generatedAt)
  const payload = { manifest, data }
  const filename = `hqs-datele-mele-${generatedAt.slice(0, 10)}.json`

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
