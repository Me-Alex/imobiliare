import { escapeCsvCell } from '@/lib/listing-import-export'

/**
 * Admin audit log viewer (Phase 39).
 *
 * Real entries only, from the two audit tables that exist:
 *
 * - `admin_audit_log` (Supabase): written ONLY by the admin dashboard
 *   PATCH handler (`writeAudit` in `src/app/api/admin/dashboard/route.ts`),
 *   best-effort after the mutation — a failed audit insert is logged to
 *   the server console and does not roll the action back. The table
 *   predates the migration history (no CREATE TABLE in the repo until
 *   Phase 39's idempotent migration); columns are inferred from the
 *   writer/reader: id, actor (admin email), action, entity, entity_id,
 *   details jsonb, metadata jsonb, created_at.
 * - `document_audit_log` (Supabase, migration 20260725190005): schema,
 *   indexes and RLS exist, but NOTHING in the app or in any migration
 *   trigger writes to it. It will normally be empty; the viewer says so
 *   instead of implying document actions are audited.
 *
 * Domain event tables (`deal_events`, `document_events`,
 * `appointment_events`, `legal_document_request_events`,
 * `property_price_history`, coin ledger) are product history, not an
 * admin audit trail, and are deliberately not merged in here.
 *
 * Privacy: actor is the only personal identifier exposed. `details` /
 * `metadata` pass an allowlist of scalar keys (see
 * AUDIT_DETAIL_ALLOWLIST); free-text notes, emails, names, IPs and
 * user-agents are never selected or returned.
 */

export type AuditSource = 'admin' | 'document'

export const AUDIT_SOURCES: readonly AuditSource[] = ['admin', 'document']

export const AUDIT_SOURCE_LABELS: Record<AuditSource, string> = {
  admin: 'Acțiuni administrative (admin_audit_log)',
  document: 'Documente (document_audit_log)',
}

/** Actions the dashboard PATCH handler actually writes. */
export const ADMIN_AUDIT_ACTIONS = [
  'UPDATE_USER',
  'UPDATE_PROPERTY',
  'REVIEW_TRUST',
  'RESOLVE_REDEMPTION',
  'SET_LEAD_SLA',
  'SET_LEAD_ROUTING',
  'DELETE_LEGACY',
  'TOGGLE_ALERT',
  // Phase 69: written by the account_deletion_requests audit trigger.
  'ACCOUNT_DELETION_REQUESTED',
  // Phase 82: written by the listing_reports audit trigger.
  'LISTING_REPORTED',
  'LISTING_MODERATION_DISMISSED',
  'LISTING_MODERATION_ACTIONED',
  'LISTING_MODERATION_APPEALED',
  'LISTING_MODERATION_RESTORED',
  // Phase 117: written by the merge_duplicate_property RPC.
  'DUPLICATE_MERGED',
] as const

/** Actions allowed by the document_audit_log CHECK constraint. */
export const DOCUMENT_AUDIT_ACTIONS = [
  'VIEW',
  'DOWNLOAD',
  'VERIFY',
  'REJECT',
  'DELETE',
] as const

export function knownAuditActions(source: AuditSource): readonly string[] {
  return source === 'admin' ? ADMIN_AUDIT_ACTIONS : DOCUMENT_AUDIT_ACTIONS
}

/**
 * Honest coverage gaps, shown in the viewer and docs. Anything not
 * listed as written above is NOT in the audit log.
 */
export const AUDIT_COVERAGE_GAPS: readonly string[] = [
  'document_audit_log nu are niciun scriitor în aplicație sau în migrări: vizualizările, descărcările și verificările de documente NU sunt înregistrate, tabelul este în mod normal gol.',
  'Moderarea tururilor virtuale (PATCH /api/admin/virtual-tours) și moderarea recenziilor de agent (RPC moderate_agent_review) nu scriu în admin_audit_log.',
  'Scrierea în admin_audit_log este best-effort, după mutație și fără tranzacție comună: o inserare eșuată lasă acțiunea efectuată, dar neînregistrată.',
  'Modificările făcute direct în Supabase/SQL, evenimentele de autentificare și acțiunile utilizatorilor non-admin nu apar aici.',
  'Deciziile de rutare automată a lead-urilor (Phase 63) sunt în tabelul lead_routing_decisions, nu aici; aici apare doar schimbarea configurației (SET_LEAD_ROUTING).',
  'Notele libere din detalii (motiv respingeri etc.) sunt stocate, dar nu sunt expuse în vizualizator sau export, pentru că textul liber poate conține date personale.',
]

/**
 * Detail keys safe to expose: enum/status/flag/number/timestamp values
 * the known writers store. Everything else (note, email, name, phone,
 * address, token-like keys, nested objects) is dropped and reported by
 * key name in `redactedKeys`.
 */
export const AUDIT_DETAIL_ALLOWLIST: readonly string[] = [
  'active',
  'agent_id',
  'decision',
  'isActive',
  'minutes',
  'previousActive',
  'previousRole',
  'previousStatus',
  'ruleCount',
  'enabledRuleCount',
  'routingEnabled',
  'published_at',
  'role',
  'status',
  'updated_at',
  // Phase 117 merge counts (numbers only; reason stays off-viewer).
  'favoritesMoved',
  'favoritesDeduped',
  'leadsMoved',
  'viewingsMoved',
  'offersMoved',
  'photosAdded',
]

export interface SanitizedAuditDetails {
  details: Record<string, string | number | boolean | null>
  redactedKeys: string[]
}

const MAX_DETAIL_STRING = 120

export function sanitizeAuditDetails(raw: unknown): SanitizedAuditDetails {
  const details: SanitizedAuditDetails['details'] = {}
  const redactedKeys: string[] = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { details, redactedKeys }
  }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!AUDIT_DETAIL_ALLOWLIST.includes(key)) {
      redactedKeys.push(key)
      continue
    }
    if (value === null || typeof value === 'boolean' || typeof value === 'number') {
      details[key] = value
    } else if (typeof value === 'string') {
      details[key] = value.slice(0, MAX_DETAIL_STRING)
    } else {
      redactedKeys.push(key)
    }
  }
  return { details, redactedKeys: redactedKeys.sort() }
}

export interface AuditEntry {
  id: string
  source: AuditSource
  /** Admin email (admin source) or user UUID (document source). */
  actor: string | null
  action: string
  entity: string
  entityId: string | null
  details: SanitizedAuditDetails['details']
  redactedKeys: string[]
  createdAt: string
}

export interface AdminAuditLogRow {
  id: unknown
  action: unknown
  entity: unknown
  entity_id: unknown
  actor: unknown
  details: unknown
  created_at: unknown
}

export interface DocumentAuditLogRow {
  id: unknown
  document_id: unknown
  action: unknown
  performed_by: unknown
  performed_at: unknown
  metadata: unknown
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

export function mapAdminAuditRow(row: AdminAuditLogRow): AuditEntry {
  const { details, redactedKeys } = sanitizeAuditDetails(row.details)
  return {
    id: asString(row.id) ?? '',
    source: 'admin',
    actor: asString(row.actor),
    action: asString(row.action) ?? '',
    entity: asString(row.entity) ?? '',
    entityId: asString(row.entity_id),
    details,
    redactedKeys,
    createdAt: asString(row.created_at) ?? '',
  }
}

export function mapDocumentAuditRow(row: DocumentAuditLogRow): AuditEntry {
  const { details, redactedKeys } = sanitizeAuditDetails(row.metadata)
  return {
    id: asString(row.id) ?? '',
    source: 'document',
    actor: asString(row.performed_by),
    action: asString(row.action) ?? '',
    entity: 'document',
    entityId: asString(row.document_id),
    details,
    redactedKeys,
    createdAt: asString(row.performed_at) ?? '',
  }
}

// ─── Query parsing ────────────────────────────────────────────────────

export interface AuditLogQuery {
  source: AuditSource
  /** Admin: email substring (case-insensitive). Document: exact UUID. */
  actor: string | null
  action: string | null
  /** Inclusive UTC calendar dates, YYYY-MM-DD. */
  from: string | null
  to: string | null
  page: number
  pageSize: number
  format: 'json' | 'csv'
}

export type AuditLogQueryResult =
  | { ok: true; query: AuditLogQuery }
  | { ok: false; error: string }

export const AUDIT_PAGE_SIZE_DEFAULT = 25
export const AUDIT_PAGE_SIZE_MAX = 100
/** Hard cap for one CSV export; truncation is reported, never silent. */
export const AUDIT_CSV_MAX_ROWS = 5000

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ACTION_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function isRealDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime())
    && parsed.toISOString().slice(0, 10) === value
}

export function parseAuditLogQuery(params: URLSearchParams): AuditLogQueryResult {
  const sourceRaw = params.get('source') ?? 'admin'
  if (!AUDIT_SOURCES.includes(sourceRaw as AuditSource)) {
    return { ok: false, error: 'Sursă de audit necunoscută.' }
  }
  const source = sourceRaw as AuditSource

  const formatRaw = params.get('format') ?? 'json'
  if (formatRaw !== 'json' && formatRaw !== 'csv') {
    return { ok: false, error: 'Format necunoscut (json sau csv).' }
  }

  const actorRaw = params.get('actor')?.trim() ?? ''
  if (actorRaw.length > 254) {
    return { ok: false, error: 'Filtrul de actor este prea lung.' }
  }
  if (actorRaw && source === 'document' && !UUID_PATTERN.test(actorRaw)) {
    return {
      ok: false,
      error: 'Pentru document_audit_log actorul este UUID-ul utilizatorului (performed_by), nu un email.',
    }
  }

  const actionRaw = params.get('action')?.trim().toUpperCase() ?? ''
  if (actionRaw && !ACTION_PATTERN.test(actionRaw)) {
    return { ok: false, error: 'Acțiune invalidă.' }
  }

  const from = params.get('from')?.trim() || null
  const to = params.get('to')?.trim() || null
  if (from && !isRealDate(from)) return { ok: false, error: 'Data de început este invalidă (YYYY-MM-DD).' }
  if (to && !isRealDate(to)) return { ok: false, error: 'Data de sfârșit este invalidă (YYYY-MM-DD).' }
  if (from && to && from > to) {
    return { ok: false, error: 'Data de început este după data de sfârșit.' }
  }

  const pageRaw = params.get('page')
  const page = pageRaw === null ? 1 : Number(pageRaw)
  if (!Number.isInteger(page) || page < 1 || page > 100000) {
    return { ok: false, error: 'Pagină invalidă.' }
  }

  const pageSizeRaw = params.get('pageSize')
  const pageSize = pageSizeRaw === null ? AUDIT_PAGE_SIZE_DEFAULT : Number(pageSizeRaw)
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    return { ok: false, error: 'Dimensiune de pagină invalidă.' }
  }

  return {
    ok: true,
    query: {
      source,
      actor: actorRaw || null,
      action: actionRaw || null,
      from,
      to,
      page,
      pageSize: Math.min(pageSize, AUDIT_PAGE_SIZE_MAX),
      format: formatRaw,
    },
  }
}

/** Escape a user substring for a PostgREST ILIKE pattern. */
export function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

/** UTC instant bounds: [from 00:00Z, day-after-to 00:00Z). */
export function auditDateBounds(query: Pick<AuditLogQuery, 'from' | 'to'>): {
  gte: string | null
  lt: string | null
} {
  const gte = query.from ? `${query.from}T00:00:00.000Z` : null
  let lt: string | null = null
  if (query.to) {
    const next = new Date(`${query.to}T00:00:00.000Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    lt = next.toISOString()
  }
  return { gte, lt }
}

// ─── Pagination ───────────────────────────────────────────────────────

export interface AuditPagination {
  page: number
  pageSize: number
  /** Exact filtered row count in the source table (count: 'exact'). */
  total: number
  totalPages: number
  hasPrevious: boolean
  hasNext: boolean
  /** 1-based inclusive range shown, 0/0 when empty. */
  rangeFrom: number
  rangeTo: number
  /** Human-readable basis so totals are never mistaken for estimates. */
  basis: string
}

export function auditPagination(
  source: AuditSource,
  page: number,
  pageSize: number,
  total: number,
  returned: number,
): AuditPagination {
  const table = source === 'admin' ? 'admin_audit_log' : 'document_audit_log'
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize)
  const rangeFrom = returned === 0 ? 0 : (page - 1) * pageSize + 1
  return {
    page,
    pageSize,
    total,
    totalPages,
    hasPrevious: page > 1,
    hasNext: page < totalPages,
    rangeFrom,
    rangeTo: returned === 0 ? 0 : rangeFrom + returned - 1,
    basis: `Total exact: ${total} rânduri filtrate în ${table} (numărătoare exactă în baza de date, nu estimare); ordonat descrescător după dată. Datele de filtrare sunt zile calendaristice UTC.`,
  }
}

// ─── CSV export ───────────────────────────────────────────────────────

export const AUDIT_CSV_COLUMNS = [
  'source',
  'id',
  'created_at',
  'actor',
  'action',
  'entity',
  'entity_id',
  'details_json',
  'redacted_keys',
] as const

export function auditEntriesToCsv(entries: readonly AuditEntry[]): string {
  const lines = [AUDIT_CSV_COLUMNS.join(',')]
  for (const entry of entries) {
    const cells: Record<(typeof AUDIT_CSV_COLUMNS)[number], string> = {
      source: entry.source,
      id: entry.id,
      created_at: entry.createdAt,
      actor: entry.actor ?? '',
      action: entry.action,
      entity: entry.entity,
      entity_id: entry.entityId ?? '',
      details_json: JSON.stringify(entry.details),
      redacted_keys: entry.redactedKeys.join(' '),
    }
    // escapeCsvCell (Phase 36) guards formula injection (=,+,-,@,|,%
    // after optional whitespace, leading tab/CR) and RFC 4180 quoting.
    lines.push(AUDIT_CSV_COLUMNS.map((column) => escapeCsvCell(cells[column])).join(','))
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export function isAuditTableMissingError(
  source: AuditSource,
  error: { message?: string } | null | undefined,
): boolean {
  const message = error?.message ?? ''
  const table = source === 'admin' ? 'admin_audit_log' : 'document_audit_log'
  return message.includes(table)
    && /does not exist|schema cache|not find|undefined_table|42P01/i.test(message)
}
