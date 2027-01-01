/**
 * Migration status detection (Phase 103), admin-only.
 *
 * The queued migrations (migration-queue.ts) are applied manually by
 * the operator; until now the app could only discover a missing one
 * when a feature hit its pre-migration grace path. This module
 * probes, per queued migration, one sentinel object the migration
 * creates (a column, a table, or a read-only RPC) through the same
 * admin-authenticated Supabase client the dashboard already uses.
 *
 * Honesty rules:
 * - 'applied' means the sentinel answered. It does not prove every
 *   statement in the file ran (a half-applied file can still answer).
 * - 'missing' means the database said the sentinel does not exist
 *   (schema-cache / undefined table/column/function errors).
 * - Everything else — permission/RLS refusal, network failure,
 *   timeout, or a migration with no safely probeable sentinel
 *   (private functions, indexes/policies on a pre-existing table) —
 *   is 'unknown', never rounded to applied or missing.
 * - Probes are read-only (`select … limit 1`, read-only RPCs with a
 *   dummy argument). Nothing here applies, alters, or writes.
 * - There is no access to supabase_migrations.schema_migrations
 *   through PostgREST, so this is sentinel evidence, labelled as
 *   such, not the migration ledger.
 */

import { MIGRATION_QUEUE } from './migration-queue'

export type MigrationProbeState = 'applied' | 'missing' | 'unknown'

export interface MigrationProbeSpec {
  file: string
  kind: 'column' | 'table' | 'rpc' | 'none'
  table?: string
  column?: string
  rpc?: string
  args?: Record<string, string>
  /** Why this sentinel, or why none is safe. Romanian, admin-facing. */
  label: string
}

const column = (
  file: string,
  table: string,
  columnName: string,
): MigrationProbeSpec => ({
  file,
  kind: 'column',
  table,
  column: columnName,
  label: `coloana ${table}.${columnName}`,
})

const table = (file: string, tableName: string): MigrationProbeSpec => ({
  file,
  kind: 'table',
  table: tableName,
  label: `tabelul ${tableName}`,
})

const rpc = (
  file: string,
  rpcName: string,
  args: Record<string, string>,
): MigrationProbeSpec => ({
  file,
  kind: 'rpc',
  rpc: rpcName,
  args,
  label: `funcția ${rpcName} (apel de citire cu argument fictiv)`,
})

const none = (file: string, label: string): MigrationProbeSpec => ({
  file,
  kind: 'none',
  label,
})

/**
 * One sentinel per queued migration, in queue order. A guard test
 * pins this list to MIGRATION_QUEUE so a new queued migration cannot
 * ship without a probe decision.
 */
export const MIGRATION_PROBES: MigrationProbeSpec[] = [
  column('20261228120000_property_trust_fields.sql', 'properties', 'responsible_name'),
  table('20261228130000_property_price_history.sql', 'property_price_history'),
  column('20261228140000_shortlist_sync.sql', 'client_favorites', 'shortlist_status'),
  table('20261228150000_deal_messages.sql', 'deal_messages'),
  table('20261228160000_lead_sla.sql', 'platform_settings'),
  column('20261229010000_signing_envelope.sql', 'document_signers', 'provider_envelope_id'),
  none('20261229020000_rls_residuals.sql',
    'doar funcții private de protecție RLS — nicio sondă sigură prin API; verifică manual în SQL editor'),
  table('20261229030000_agent_availability.sql', 'agent_availability_windows'),
  column('20261229040000_gallery_blur_and_notification_prefs.sql', 'properties', 'gallery_blur_urls'),
  column('20261229050000_public_agent_profiles.sql', 'profiles', 'public_profile'),
  table('20261229060000_agent_reviews.sql', 'agent_reviews'),
  column('20261229070000_rental_trust_fields.sql', 'properties', 'rental_deposit_amount'),
  column('20261229080000_saved_search_alert_preference.sql', 'saved_searches', 'alert_preference'),
  column('20261229090000_offer_terms_expiry.sql', 'property_offers', 'deposit_amount'),
  column('20261230010000_project_developer_fields.sql', 'properties', 'project_name'),
  table('20261230020000_agent_availability_depth.sql', 'agent_calendar_feed_tokens'),
  rpc('20261230030000_notification_preference_matrix.sql', 'notification_opted_out',
    { p_email: '', p_key: '__probe__' }),
  rpc('20261230040000_notification_locale.sql', 'notification_locale', { p_email: '' }),
  none('20261230050000_admin_audit_log_viewer.sql',
    'tabelul admin_audit_log preexistă migrării; indexurile și politicile adăugate nu pot fi sondate prin API'),
  table('20261230060000_tenant_profiles.sql', 'tenant_profiles'),
  table('20261230070000_rent_ledger.sql', 'rent_ledger_entries'),
  table('20261230080000_deal_milestones.sql', 'deal_milestones'),
  table('20261230090000_agent_api_keys_webhooks.sql', 'agent_api_keys'),
  column('20261230100000_saved_search_organization.sql', 'saved_searches', 'folder'),
  column('20261230110000_viewing_feedback_structured.sql', 'appointments', 'feedback_condition_rating'),
  table('20261230120000_document_vault.sql', 'document_shares'),
  rpc('20261230130000_agent_leaderboard.sql', 'public_agent_leaderboard', {}),
  table('20261231010000_lead_routing_rules.sql', 'lead_routing_decisions'),
  table('20261231020000_account_deletion_requests.sql', 'account_deletion_requests'),
  column('20261231030000_listing_freshness.sql', 'properties', 'last_confirmed_at'),
  table('20261231040000_listing_moderation.sql', 'listing_reports'),
  column('20261231050000_contact_reveal.sql', 'profiles', 'contact_reveal_opt_in'),
  rpc('20261231060000_quiet_hours.sql', 'notification_quiet_hours', { p_email: '' }),
  none('20270101010000_listing_publish_gate.sql',
    'trigger de publicare pe properties — nu poate fi sondat fără o scriere; verifică prin smoke-ul din coadă'),
  none('20270101020000_lead_dedupe_indexes.sql', 'doar indexuri de căutare pe leads — nu pot fi sondate prin API; verifică în SQL editor'),
  none('20270101030000_viewing_reschedule.sql', 'trigger + politică RLS pe appointments — nu pot fi sondate fără o scriere; verifică prin smoke-ul din coadă'),
  column('20270101040000_offer_deal_conversion.sql', 'deal_rooms', 'accepted_offer_id'),
  column('20270101050000_document_request_response.sql', 'deal_document_requirements', 'response_note'),
  table('20270101060000_agent_response_templates.sql', 'agent_response_templates'),
  table('20270101070000_viewing_itinerary_shares.sql', 'viewing_itinerary_shares'),
  table('20270101080000_mortgage_handoff_consents.sql', 'mortgage_handoff_consents'),
  column('20270101090000_duplicate_merge.sql', 'properties', 'merged_into_id'),
]

export interface MigrationStatusItem {
  position: number
  file: string
  summary: string
  probe: string
  state: MigrationProbeState
  /** Coarse reason for unknown/missing; never raw DB content. */
  detail: string | null
}

export interface MigrationStatusReport {
  items: MigrationStatusItem[]
  counts: Record<MigrationProbeState, number>
  /** First missing migration in queue order, if any. */
  firstMissing: string | null
  /** Applied migrations sitting after a missing one (out of order). */
  appliedAfterMissing: string[]
  verdict: string
  basis: string
}

export interface MigrationProbeError {
  code?: string
  message?: string
}

const MISSING_CODES = new Set(['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42703', '42883'])
const MISSING_MESSAGE =
  /does not exist|could not find the (table|column|function)|schema cache|undefined (table|column|function)/i

/** Classify one probe outcome. Pure; the executor feeds it errors. */
export function classifyProbeError(
  error: MigrationProbeError | null,
): { state: MigrationProbeState; detail: string | null } {
  if (!error) return { state: 'applied', detail: null }
  const code = error.code ?? ''
  const message = error.message ?? ''
  if (MISSING_CODES.has(code) || MISSING_MESSAGE.test(message)) {
    return { state: 'missing', detail: 'obiectul-santinelă nu există în baza de date' }
  }
  if (code === '42501' || /permission denied|row-level security/i.test(message)) {
    return {
      state: 'unknown',
      detail: 'sonda a fost refuzată de permisiuni/RLS — nu dovedește nici prezența, nici absența',
    }
  }
  return {
    state: 'unknown',
    detail: 'sonda nu a primit un răspuns concludent (rețea, timeout sau eroare neclasificată)',
  }
}

/** Minimal client surface the executor needs (admin-authenticated). */
export interface MigrationProbeClient {
  from: (table: string) => {
    select: (columns: string) => {
      limit: (count: number) => PromiseLike<{ error: MigrationProbeError | null }>
    }
  }
  rpc: (
    fn: string,
    args: Record<string, string>,
  ) => PromiseLike<{ error: MigrationProbeError | null }>
}

const PROBE_TIMEOUT_MS = 3_000
const PROBE_BATCH = 8

async function probeOne(
  client: MigrationProbeClient,
  spec: MigrationProbeSpec,
  timeoutMs: number,
): Promise<{ state: MigrationProbeState; detail: string | null }> {
  if (spec.kind === 'none') {
    return { state: 'unknown', detail: spec.label }
  }
  try {
    const work =
      spec.kind === 'rpc'
        ? client.rpc(spec.rpc ?? '', spec.args ?? {})
        : client
            .from(spec.table ?? '')
            .select(spec.kind === 'column' ? (spec.column ?? 'id') : 'id')
            .limit(1)
    let timer: ReturnType<typeof setTimeout> | undefined
    const result = await Promise.race([
      Promise.resolve(work),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('probe timeout')), timeoutMs)
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer)
    })
    return classifyProbeError(result.error)
  } catch {
    return {
      state: 'unknown',
      detail: 'sonda nu a primit un răspuns concludent (rețea, timeout sau eroare neclasificată)',
    }
  }
}

export function summarizeMigrationStatus(
  items: MigrationStatusItem[],
): MigrationStatusReport {
  const counts: Record<MigrationProbeState, number> = {
    applied: 0,
    missing: 0,
    unknown: 0,
  }
  for (const item of items) counts[item.state] += 1

  const firstMissingItem = items.find((item) => item.state === 'missing') ?? null
  const appliedAfterMissing = firstMissingItem
    ? items
        .filter(
          (item) =>
            item.position > firstMissingItem.position && item.state === 'applied',
        )
        .map((item) => item.file)
    : []

  const total = items.length
  let verdict: string
  if (counts.missing === 0 && counts.unknown === 0) {
    verdict = `Toate cele ${total} migrări din coadă răspund la sondă. Aplicarea completă a fiecărui fișier rămâne de confirmat în jurnalul Supabase.`
  } else if (firstMissingItem) {
    verdict =
      `Prima migrare lipsă în ordinea cozii: #${firstMissingItem.position} ${firstMissingItem.file}. ` +
      `Aplică de aici în jos, în ordine (docs/migrations-apply.md).` +
      (appliedAfterMissing.length > 0
        ? ` Atenție: ${appliedAfterMissing.length} migrări ulterioare răspund deja la sondă — coada nu a fost aplicată strict în ordine.`
        : '') +
      (counts.unknown > 0
        ? ` ${counts.unknown} migrări au stare necunoscută la sondă și trebuie verificate manual.`
        : '')
  } else {
    verdict = `Nicio migrare nu lipsește dovedit, dar ${counts.unknown} au stare necunoscută la sondă — verifică-le manual în SQL editor înainte de a declara coada aplicată.`
  }

  return {
    items,
    counts,
    firstMissing: firstMissingItem?.file ?? null,
    appliedAfterMissing,
    verdict,
    basis:
      'Sonde de citire pe câte un obiect-santinelă per migrare (coloană/tabel/funcție), prin clientul autentificat ca admin. „Aplicată" înseamnă că santinela răspunde, nu că fiecare instrucțiune din fișier a rulat; registrul supabase_migrations nu este accesibil prin API.',
  }
}

/**
 * Run all probes (batched, timeout-bounded) and summarize. A null
 * client (Supabase unconfigured) yields all-unknown, never a guess.
 */
export async function probeMigrationStatus(
  client: MigrationProbeClient | null,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<MigrationStatusReport> {
  const items: MigrationStatusItem[] = []
  for (let start = 0; start < MIGRATION_PROBES.length; start += PROBE_BATCH) {
    const batch = MIGRATION_PROBES.slice(start, start + PROBE_BATCH)
    const results = await Promise.all(
      batch.map(async (spec, offset) => {
        const position = start + offset + 1
        const queued = MIGRATION_QUEUE[start + offset]
        const outcome = client
          ? await probeOne(client, spec, timeoutMs)
          : {
              state: 'unknown' as const,
              detail: 'Supabase nu este configurat în acest mediu — nicio sondă nu a rulat',
            }
        return {
          position,
          file: spec.file,
          summary: queued?.summary ?? '',
          probe: spec.label,
          state: outcome.state,
          detail: outcome.detail,
        }
      }),
    )
    items.push(...results)
  }
  return summarizeMigrationStatus(items)
}
