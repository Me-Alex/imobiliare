# Migrations apply pack (Phase 72 — preparation; NOT applied)

Status when written: **none of the 42 migrations below has been
applied by Muse.** Applying them is a manual user action in the
Supabase SQL editor. This pack makes that action exact: fixed order,
per-file smoke check, and a repo-side validator.

Canonical manifest: `src/lib/migration-queue.ts` (guard-tested against
this document and the files on disk). Deploy order relative to apply:
either order works — code tolerates every queued migration being
absent (pre-migration grace: honest unavailable / not-saved /
`migration_pending` states, never fabricated data). See
[`deploy-runbook.md`](deploy-runbook.md) §3.

## Before you start

1. **Backup first** — Supabase point-in-time recovery or a dump, and
   note the timestamp you could restore to.
2. Run the validator against the exact tree you are about to apply
   from; it must exit 0:

   ```bash
   bun run check:migrations          # order/idempotency/completeness
   bun run check:migrations --pack   # + sha256 per file + smoke checks
   ```

   The validator reads disk only; it connects to nothing and applies
   nothing. If it reports an unlisted queued-era file, stop: the pack
   and the tree disagree, and applying a subset out of order is how
   dependent migrations (e.g. #11 on #10, #27 on #10/#11, #29 on #19)
   break.
3. Confirm you are in the **production** Supabase project (check the
   project ref in the dashboard URL against
   `NEXT_PUBLIC_SUPABASE_URL`'s host — compare, don't paste keys).

## Apply procedure (repeat per file, in order)

1. Open the file from `supabase/migrations/` in the repo. Optionally
   verify its sha256 against `check:migrations --pack` output so the
   pasted SQL is byte-identical to the reviewed file.
2. Paste the **whole file** into the Supabase SQL editor and run it.
   Every queued file is written to be idempotent (guard-tested for
   idempotency markers), so re-running a file after a partial failure
   is the intended recovery — do not hand-edit statements out.
3. If a file errors: stop, do not skip ahead. Note the file number
   and the exact error; later files may depend on it. Re-running the
   same file after fixing the cause is safe; skipping is not.
4. Run that row's smoke check in the app before moving on, or batch
   smoke checks per group (1–5, 6–11, 12–19, 20–23, 24–27, 28–32) if
   you prefer — but record which group you verified.
5. Tick the row off here/in your checklist copy with the date. The
   record of what was applied when lives with you; the repo cannot
   observe the database directly — since Phase 103 the admin
   dashboard probes one sentinel object per queued migration and
   reports applied/missing/unknown, which is evidence, not the ledger.

## The queue (42, strict order)

| # | File | Adds | Smoke check |
| --- | --- | --- | --- |
| 1 | `20261228120000_property_trust_fields.sql` | Listing trust fields + verification queue | A listing shows declared trust fields; Admin verification queue loads. |
| 2 | `20261228130000_property_price_history.sql` | Recorded price history (trigger-written) | Edit a listing price; exactly one new history row appears, none fabricated. |
| 3 | `20261228140000_shortlist_sync.sql` | Favorite status/notes + saved-search sync | Save a favorite + saved search, reload: both persist. |
| 4 | `20261228150000_deal_messages.sql` | Per-deal messaging | Send a deal message as one participant; the other sees it. |
| 5 | `20261228160000_lead_sla.sql` | Lead first-response stamps + configurable SLA target | Submit a test lead; response_due_at ≈ created + configured target. |
| 6 | `20261229010000_signing_envelope.sql` | Signing envelope (SIMPLE-only until eIDAS vendor chosen) | Click-to-sign still works and stays labelled not-qualified. |
| 7 | `20261229020000_rls_residuals.sql` | RLS residuals (deal-room parties, follow-up lead link) | Non-participant still cannot read/update a deal room. |
| 8 | `20261229030000_agent_availability.sql` | Agent availability windows/exceptions | Booking offers only real agent windows; no invented staff. |
| 9 | `20261229040000_gallery_blur_and_notification_prefs.sql` | Gallery blur persistence + notification prefs | Uploaded photo blur placeholder survives reload. |
| 10 | `20261229050000_public_agent_profiles.sql` | Opt-in public agent profiles | Opt an agent in; profile appears. Nobody is public by default. |
| 11 | `20261229060000_agent_reviews.sql` | Verified agent reviews (depends on public profiles) | Complete a viewing, submit + approve a review; it appears on the profile. |
| 12 | `20261229070000_rental_trust_fields.sql` | Rental declared terms | A rental listing shows its declared deposit/advance/terms. |
| 13 | `20261229080000_saved_search_alert_preference.sql` | Saved-search alert mode runner/visit-only | A visit-only saved search is skipped by the alert runner. |
| 14 | `20261229090000_offer_terms_expiry.sql` | Structured offer terms + expiry | An offer with a validity deadline expires/closes as labelled. |
| 15 | `20261230010000_project_developer_fields.sql` | Declared project/building/developer fields | Declare a project on 3+ listings; /proiecte/[slug] groups them. |
| 16 | `20261230020000_agent_availability_depth.sql` | Recurring exceptions + calendar-feed tokens | Agent .ics feed URL loads and stops working after revocation. |
| 17 | `20261230030000_notification_preference_matrix.sql` | Notification preference matrix | Notification center groups/filters; mark-all-read verifies. |
| 18 | `20261230040000_notification_locale.sql` | Account-stored notification locale | EN alert/digest copy renders for an English-locale account. |
| 19 | `20261230050000_admin_audit_log_viewer.sql` | Audit-log viewer indexes/RLS | Admin → Jurnal de audit filters, paginates with stated basis, exports CSV. |
| 20 | `20261230060000_tenant_profiles.sql` | Tenant profiles + hash-stored share tokens | Share link signed-out shows only ticked fields; revoke stops it. |
| 21 | `20261230070000_rent_ledger.sql` | Landlord rent ledger | Add rent-ledger rows; CSV/.ics export round-trips. |
| 22 | `20261230080000_deal_milestones.sql` | Deal milestone templates/instances | Apply a template; done states cite a dosar record or labelled manual confirmation. |
| 23 | `20261230090000_agent_api_keys_webhooks.sql` | Agent API keys + webhooks/deliveries | Create a key (shown once), call /api/agent-api/v1/me, revoke, confirm rejection; webhook test ping only. |
| 24 | `20261230100000_saved_search_organization.sql` | Saved-search folders/tags | Folder + tag a saved search; share link carries filters only. |
| 25 | `20261230110000_viewing_feedback_structured.sql` | Structured viewing feedback dimensions/tags | Leave structured feedback; owner aggregates appear only from n≥3. |
| 26 | `20261230120000_document_vault.sql` | Document expiry/version chains + expiring shares | Share a document with expiry, open signed-out, revoke, confirm neutral inactive state. |
| 27 | `20261230130000_agent_leaderboard.sql` | Opt-in agent leaderboard RPC, sample floors in-database | /agenti/clasament ranks per metric with n= floors (or honest not-activated before apply). |
| 28 | `20261231010000_lead_routing_rules.sql` | Lead routing rules + per-decision audit, historical behaviour seeded | Admin lead-routing panel saves rules; decisions appear with explicit reasons. |
| 29 | `20261231020000_account_deletion_requests.sql` | GDPR deletion-request records + audit trigger (request-only) | Profil → datele mele exports own-data JSON; deletion request records PENDING, nothing deleted. |
| 30 | `20261231030000_listing_freshness.sql` | Listing freshness: last_confirmed_at/by, no backfill (Phase 81) | Owner/agent confirms a published listing; card/detail show Disponibilitate confirmată with date. |
| 31 | `20261231040000_listing_moderation.sql` | Listing reports, takedown/appeal state, audit triggers (Phase 82) | Report a listing; admin takedown unpublishes with reason; owner appeal restores or is rejected, all in audit log. |
| 32 | `20261231050000_contact_reveal.sql` | Agent contact-reveal opt-in + reveal log + RPC (Phase 83) | Opted-in agent contact reveals only after login, logged; non-opted-in stays unavailable. |
| 33 | `20261231060000_quiet_hours.sql` | Quiet-hours opt-in RPC for notification emails (Phase 96) | Enable Ore liniștite in Profil; a night-time alert email records SKIPPED_QUIET_HOURS, in-app row remains. |
| 34 | `20270101010000_listing_publish_gate.sql` | Publish-gate trigger: core/price/photo blockers on transition to PUBLISHED (Phase 104) | Try publishing a listing without photos/price: database rejects with reasons; a complete listing publishes. |
| 35 | `20270101020000_lead_dedupe_indexes.sql` | Lead dedupe lookup indexes (Phase 105; detection is read-time, nothing auto-deleted) | CRM shows probable-duplicate/spam labels with signals; leads stay in queue. |
| 36 | `20270101030000_viewing_reschedule.sql` | Client viewing reschedule (reconfirm) + availability guard on slot updates (Phase 106) | Client reschedules a confirmed viewing: lands PENDING at new slot; occupied slot rejected, original untouched. |
| 37 | `20270101040000_offer_deal_conversion.sql` | Offer-to-deal conversion: terms snapshot, parties, requirements, orphan-offer room (Phase 107) | Accept an offer: dosar shows agreed terms snapshot + parties; accepting again is rejected, no duplicate dosar. |
| 38 | `20270101050000_document_request_response.sql` | Document request response/review RPCs + DECLINED/NEEDS_INFO states (Phase 108) | Agent requests a specific document; client uploads or declines with reason; agent approves/rejects/needs-info, all tracked in dosar. |

| 39 | `20270101060000_agent_response_templates.sql` | Agent-owned response templates, owner-only RLS, agent/admin create (Phase 112) | Agent creates a template in CRM, previews it filled from a lead, copies/opens mail manually; another agent cannot see it. |
| 40 | `20270101070000_viewing_itinerary_shares.sql` | Tenant viewing itinerary share snapshots, hash token + expiry/revoke, no agent contact data (Phase 114) | Client shares itinerary from day planner, opens link signed-out (no agent phone/email), revokes, link goes inactive. |
| 41 | `20270101080000_mortgage_handoff_consents.sql` | Mortgage handoff consent records, exact scope snapshot, own-only RLS, nothing sent (Phase 115) | Record consent on calculator with ticked fields, copy summary, revoke; another account cannot see it; nothing is sent. |
| 42 | `20270101090000_duplicate_merge.sql` | Admin duplicate merge RPC: dry-run preview, move favorites/leads/viewings/offers/photos, archive duplicate, audit counts (Phase 117) | Admin dry-runs a duplicate pair (counts shown, nothing changes), executes with a reason: duplicate ARCHIVED with merged_into stamp, favorites/leads/viewings on canonical, DUPLICATE_MERGED in audit log; re-run says already merged. |

## After the last file

- [ ] Re-run `bun run check:migrations` (still green; it validates the
      pack, not the database).
- [ ] `/api/health` still `200`; home/catalog/listing pages render.
- [ ] Spot-check the previously not-activated surfaces now activate:
      public agent profiles, leaderboard, tenant profiles, document
      vault shares, lead-routing panel, data export/deletion request.
- [ ] Tell Muse which rows you applied and when, so the go-live
      checklist and memory stop saying "42 queued".
- [ ] Demo cleanup ([`demo-cleanup.md`](demo-cleanup.md)) is a
      separate manual procedure — applying migrations does not remove
      demo rows, and demo cleanup does not apply migrations.
