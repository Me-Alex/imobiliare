/**
 * Queued Supabase migration manifest + validator (Phase 72).
 *
 * The 42 migrations below are prepared, NOT applied: applying them is a
 * manual user action in the Supabase SQL editor, strictly in this
 * order (docs/migrations-apply.md). Code tolerates any of them being
 * absent (pre-migration grace: honest unavailable / not-saved /
 * migration_pending states), so this manifest exists to make the
 * manual apply exact and auditable, not to gate the app.
 *
 * The validator is pure: callers supply file names + contents. It
 * checks the queue is complete, ordered, idempotency-marked and free
 * of top-level destructive statements. It never connects to a database.
 */

export interface QueuedMigration {
  file: string
  /** What it adds, in one line. */
  summary: string
  /** Post-apply smoke check a human can run in the app/SQL editor. */
  smoke: string
}

export const MIGRATION_QUEUE: QueuedMigration[] = [
  { file: '20261228120000_property_trust_fields.sql', summary: 'Listing trust fields + verification queue', smoke: 'A listing shows declared trust fields; Admin verification queue loads.' },
  { file: '20261228130000_property_price_history.sql', summary: 'Recorded price history (trigger-written)', smoke: 'Edit a listing price; exactly one new history row appears, none fabricated.' },
  { file: '20261228140000_shortlist_sync.sql', summary: 'Favorite status/notes + saved-search sync', smoke: 'Save a favorite + saved search, reload: both persist.' },
  { file: '20261228150000_deal_messages.sql', summary: 'Per-deal messaging', smoke: 'Send a deal message as one participant; the other sees it.' },
  { file: '20261228160000_lead_sla.sql', summary: 'Lead first-response stamps + configurable SLA target', smoke: 'Submit a test lead; response_due_at ≈ created + configured target.' },
  { file: '20261229010000_signing_envelope.sql', summary: 'Signing envelope (SIMPLE-only until eIDAS vendor chosen)', smoke: 'Click-to-sign still works and stays labelled not-qualified.' },
  { file: '20261229020000_rls_residuals.sql', summary: 'RLS residuals (deal-room parties, follow-up lead link)', smoke: 'Non-participant still cannot read/update a deal room.' },
  { file: '20261229030000_agent_availability.sql', summary: 'Agent availability windows/exceptions', smoke: 'Booking offers only real agent windows; no invented staff.' },
  { file: '20261229040000_gallery_blur_and_notification_prefs.sql', summary: 'Gallery blur persistence + notification prefs', smoke: 'Uploaded photo blur placeholder survives reload.' },
  { file: '20261229050000_public_agent_profiles.sql', summary: 'Opt-in public agent profiles', smoke: 'Opt an agent in; profile appears. Nobody is public by default.' },
  { file: '20261229060000_agent_reviews.sql', summary: 'Verified agent reviews (depends on public profiles)', smoke: 'Complete a viewing, submit + approve a review; it appears on the profile.' },
  { file: '20261229070000_rental_trust_fields.sql', summary: 'Rental declared terms', smoke: 'A rental listing shows its declared deposit/advance/terms.' },
  { file: '20261229080000_saved_search_alert_preference.sql', summary: 'Saved-search alert mode runner/visit-only', smoke: 'A visit-only saved search is skipped by the alert runner.' },
  { file: '20261229090000_offer_terms_expiry.sql', summary: 'Structured offer terms + expiry', smoke: 'An offer with a validity deadline expires/closes as labelled.' },
  { file: '20261230010000_project_developer_fields.sql', summary: 'Declared project/building/developer fields', smoke: 'Declare a project on 3+ listings; /proiecte/[slug] groups them.' },
  { file: '20261230020000_agent_availability_depth.sql', summary: 'Recurring exceptions + calendar-feed tokens', smoke: 'Agent .ics feed URL loads and stops working after revocation.' },
  { file: '20261230030000_notification_preference_matrix.sql', summary: 'Notification preference matrix', smoke: 'Notification center groups/filters; mark-all-read verifies.' },
  { file: '20261230040000_notification_locale.sql', summary: 'Account-stored notification locale', smoke: 'EN alert/digest copy renders for an English-locale account.' },
  { file: '20261230050000_admin_audit_log_viewer.sql', summary: 'Audit-log viewer indexes/RLS', smoke: 'Admin → Jurnal de audit filters, paginates with stated basis, exports CSV.' },
  { file: '20261230060000_tenant_profiles.sql', summary: 'Tenant profiles + hash-stored share tokens', smoke: 'Share link signed-out shows only ticked fields; revoke stops it.' },
  { file: '20261230070000_rent_ledger.sql', summary: 'Landlord rent ledger', smoke: 'Add rent-ledger rows; CSV/.ics export round-trips.' },
  { file: '20261230080000_deal_milestones.sql', summary: 'Deal milestone templates/instances', smoke: 'Apply a template; done states cite a dosar record or labelled manual confirmation.' },
  { file: '20261230090000_agent_api_keys_webhooks.sql', summary: 'Agent API keys + webhooks/deliveries', smoke: 'Create a key (shown once), call /api/agent-api/v1/me, revoke, confirm rejection; webhook test ping only.' },
  { file: '20261230100000_saved_search_organization.sql', summary: 'Saved-search folders/tags', smoke: 'Folder + tag a saved search; share link carries filters only.' },
  { file: '20261230110000_viewing_feedback_structured.sql', summary: 'Structured viewing feedback dimensions/tags', smoke: 'Leave structured feedback; owner aggregates appear only from n≥3.' },
  { file: '20261230120000_document_vault.sql', summary: 'Document expiry/version chains + expiring shares', smoke: 'Share a document with expiry, open signed-out, revoke, confirm neutral inactive state.' },
  { file: '20261230130000_agent_leaderboard.sql', summary: 'Opt-in agent leaderboard RPC, sample floors in-database', smoke: '/agenti/clasament ranks per metric with n= floors (or honest not-activated before apply).' },
  { file: '20261231010000_lead_routing_rules.sql', summary: 'Lead routing rules + per-decision audit, historical behaviour seeded', smoke: 'Admin lead-routing panel saves rules; decisions appear with explicit reasons.' },
  { file: '20261231020000_account_deletion_requests.sql', summary: 'GDPR deletion-request records + audit trigger (request-only)', smoke: 'Profil → datele mele exports own-data JSON; deletion request records PENDING, nothing deleted.' },
  { file: '20261231030000_listing_freshness.sql', summary: 'Listing freshness: last_confirmed_at/by, no backfill (Phase 81)', smoke: 'Owner/agent confirms a published listing; card/detail show Disponibilitate confirmată with date.' },
  { file: '20261231040000_listing_moderation.sql', summary: 'Listing reports, takedown/appeal state, audit triggers (Phase 82)', smoke: 'Report a listing; admin takedown unpublishes with reason; owner appeal restores or is rejected, all in audit log.' },
  { file: '20261231050000_contact_reveal.sql', summary: 'Agent contact-reveal opt-in + reveal log + RPC (Phase 83)', smoke: 'Opted-in agent contact reveals only after login, logged; non-opted-in stays unavailable.' },
  { file: '20261231060000_quiet_hours.sql', summary: 'Quiet-hours opt-in RPC for notification emails (Phase 96)', smoke: 'Enable Ore liniștite in Profil; a night-time alert email records SKIPPED_QUIET_HOURS, in-app row remains.' },
  { file: '20270101010000_listing_publish_gate.sql', summary: 'Publish-gate trigger: core/price/photo blockers on transition to PUBLISHED (Phase 104)', smoke: 'Try publishing a listing without photos/price: database rejects with reasons; a complete listing publishes.' },
  { file: '20270101020000_lead_dedupe_indexes.sql', summary: 'Lead dedupe lookup indexes (Phase 105; detection is read-time, nothing auto-deleted)', smoke: 'CRM shows probable-duplicate/spam labels with signals; leads stay in queue.' },
  { file: '20270101030000_viewing_reschedule.sql', summary: 'Client viewing reschedule (reconfirm) + availability guard on slot updates (Phase 106)', smoke: 'Client reschedules a confirmed viewing: lands PENDING at new slot; occupied slot rejected, original untouched.' },
  { file: '20270101040000_offer_deal_conversion.sql', summary: 'Offer-to-deal conversion: terms snapshot, parties, requirements, orphan-offer room (Phase 107)', smoke: 'Accept an offer: dosar shows agreed terms snapshot + parties; accepting again is rejected, no duplicate dosar.' },
  { file: '20270101050000_document_request_response.sql', summary: 'Document request response/review RPCs + DECLINED/NEEDS_INFO states (Phase 108)', smoke: 'Agent requests a specific document; client uploads or declines with reason; agent approves/rejects/needs-info, all tracked in dosar.' },
  { file: '20270101060000_agent_response_templates.sql', summary: 'Agent-owned response templates, owner-only RLS, agent/admin create (Phase 112)', smoke: 'Agent creates a template in CRM, previews it filled from a lead, copies/opens mail manually; another agent cannot see it.' },
  { file: '20270101070000_viewing_itinerary_shares.sql', summary: 'Tenant viewing itinerary share snapshots, hash token + expiry/revoke, no agent contact data (Phase 114)', smoke: 'Client shares itinerary from day planner, opens link signed-out (no agent phone/email), revokes, link goes inactive.' },
  { file: '20270101080000_mortgage_handoff_consents.sql', summary: 'Mortgage handoff consent records, exact scope snapshot, own-only RLS, nothing sent (Phase 115)', smoke: 'Record consent on calculator with ticked fields, copy summary, revoke; another account cannot see it; nothing is sent.' },
  { file: '20270101090000_duplicate_merge.sql', summary: 'Admin duplicate merge RPC: dry-run preview, move favorites/leads/viewings/offers/photos, archive duplicate, audit counts (Phase 117)', smoke: 'Admin dry-runs a duplicate pair (counts shown, nothing changes), executes with a reason: duplicate ARCHIVED with merged_into stamp, favorites/leads/viewings on canonical, DUPLICATE_MERGED in audit log; re-run says already merged.' },
]

export interface MigrationFile {
  name: string
  content: string
}

const IDEMPOTENCY_MARKER =
  /if not exists|create or replace|drop policy if exists|drop trigger if exists|on conflict/i

/** Top-level destructive statements have no place in the queued pack. */
const DESTRUCTIVE = /^\s*(drop\s+table|truncate\b|delete\s+from)/im

function timestampOf(file: string): string {
  return file.slice(0, 14)
}

/**
 * Validate the on-disk queue against the manifest. Returns problem
 * strings; empty = the pack is exactly as prepared. Only files from
 * the queued era (202612*) are considered; older applied history is
 * out of scope.
 */
export function validateMigrationQueue(files: MigrationFile[]): string[] {
  const problems: string[] = []
  const byName = new Map(files.map((file) => [file.name, file.content]))

  let previous = ''
  for (const [index, queued] of MIGRATION_QUEUE.entries()) {
    const position = index + 1
    const stamp = timestampOf(queued.file)
    if (!/^\d{14}_[a-z0-9_]+\.sql$/.test(queued.file)) {
      problems.push(`#${position} ${queued.file}: name is not <14-digit timestamp>_<slug>.sql`)
    }
    if (stamp <= previous) {
      problems.push(`#${position} ${queued.file}: timestamp is not strictly after the previous queued migration`)
    }
    previous = stamp

    const content = byName.get(queued.file)
    if (content === undefined) {
      problems.push(`#${position} ${queued.file}: file missing from supabase/migrations/`)
      continue
    }
    if (content.trim().length === 0) {
      problems.push(`#${position} ${queued.file}: file is empty`)
    }
    if (!IDEMPOTENCY_MARKER.test(content)) {
      problems.push(`#${position} ${queued.file}: no idempotency marker (if not exists / create or replace / drop … if exists / on conflict) — re-running it must be safe`)
    }
    // Phase 117: a DELETE inside a $$...$$ function body (favorites
    // dedupe in the merge RPC) is not a top-level destructive
    // statement; strip function bodies before checking.
    const topLevel = content.replace(/\$\$[\s\S]*?\$\$/g, '$$…$$')
    if (DESTRUCTIVE.test(topLevel)) {
      problems.push(`#${position} ${queued.file}: contains a top-level destructive statement (drop table / truncate / delete from)`)
    }
  }

  const manifestNames = new Set(MIGRATION_QUEUE.map((queued) => queued.file))
  for (const file of files) {
    if ((file.name.startsWith('202612') || file.name.startsWith('202701')) && !manifestNames.has(file.name)) {
      problems.push(`${file.name}: queued-era migration not in the manifest — add it to MIGRATION_QUEUE + docs/migrations-apply.md before applying anything`)
    }
  }

  return problems
}
