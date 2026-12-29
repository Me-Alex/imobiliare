# Canonical data model — who owns what

Three stores exist. This document is the decision record for which one is
canonical per domain, so a feature never has to guess. If code and this
document disagree, that is a bug in one of them — fix it in the same change.

## Stores

| Store | Where | Access path |
| --- | --- | --- |
| Supabase (Postgres + Auth + Storage) | Hosted project, `NEXT_PUBLIC_SUPABASE_URL` | `@supabase/supabase-js` client (`src/lib/supabase.ts`), RLS-governed; schema in `supabase/migrations/` + `supabase-setup.sql` |
| Cloudflare D1 | Worker binding `DB` (`wrangler.toml`) | Prisma-shaped adapter `src/lib/db-d1.ts` via `getSafeDb()` (`src/lib/edge-db.ts`) |
| Prisma + SQLite | Local only, `DATABASE_URL=file:…` | Same `getSafeDb()`; schema in `prisma/schema.prisma`, seed in `prisma/seed.ts` |
| Demo catalogue | In-repo constants | `src/lib/mock-data.ts` (`isDemo: true` on every entry) |

D1 and local SQLite share the Prisma schema's table shape; they are the
same logical store in two environments, never two sources at once.

## Ownership by domain

| Domain | Canonical store | Notes |
| --- | --- | --- |
| Auth users, sessions | Supabase Auth | Client-side session (localStorage); no SSR cookies. Layout gates are client-side for this reason. |
| Profiles, roles | Supabase `profiles` | Role checks in `src/lib/account-roles.ts`; API routes verify the bearer token server-side. |
| Published listings (public catalog) | Supabase `properties` **merged with** D1/SQLite `Property` | `/api/properties` merges both by slug, Supabase winning on conflict. This dual-write is legacy: new listing writes go to Supabase; D1 rows are read-only legacy inventory until migrated. |
| Listing trust fields (commission, monthly costs, energy class/certificate, cadastre, documents, responsible person, verification) | Supabase `properties` trust columns (migration `20261228120000_property_trust_fields.sql`); Prisma `Property` mirrors the shape for D1/SQLite legacy rows | Declared values are written only via `PATCH /api/properties/trust` (owner/agent, validated, verification fields rejected). `trust_verification_status`/`trust_verified_at` are admin-only: the `REVIEW_TRUST` admin action sets them, and the `protect_property_trust_verification` DB trigger blocks non-admin changes and resets verification when declared values change. Until the migration is applied, reads/writes fall back to the pre-trust shape and the UI shows honest absence. Canonical names/labels/validation: `src/lib/trust-fields.ts`. |
| Listing price history | Supabase `property_price_history` (migration `20261228130000_property_price_history.sql`); Prisma `PropertyPriceHistory` mirrors the shape for D1/SQLite legacy rows | Written ONLY by the `record_property_price_change` DB trigger on `properties` (insert → `initial` baseline, price update → `update`/`admin`/`import` by actor); the app never inserts history rows and clients have no write grants (RLS: public read for PUBLISHED, owner/agent own, admin all). Recording starts at the migration: existing listings get one `initial` baseline (current price at `created_at`), earlier changes are unknown and the UI says so. Detail reads are bounded (50, newest first); catalog/compare/favorites carry only the last-change summary. Until the migration is applied, history reads fall back to honest absence (`Indisponibil`). D1-legacy and demo listings have no history. Canonical logic: `src/lib/price-history.ts`. |
| Virtual tours | Supabase `virtual_tours`, `virtual_tour_scenes`, `virtual_tour_hotspots` + Storage buckets | Demo tour (`src/lib/demo-virtual-tours.ts`) only fills listings with no real tour and is labelled demo. |
| Zones, market data | D1/SQLite `Zone`, `MarketData`, `PropertyAnalytics` | No Supabase equivalent yet. Zone evidence pages compute medians from listings and exclude demo rows. |
| Zone / listing surroundings (transport, schools, parks) | OpenStreetMap via Overpass API, fetched server-side only; in-memory cache (7d success / 10min failure), no DB table | Derived public data (ODbL, attributed in UI), recomputable — never stored as canonical. Zone reference point = median position of the zone's real published listings with coordinates (n≥3, demo excluded); below that, explicit insufficient state, no invented zone centre. Listing reference = published position; demo/no-coordinate listings show honest absence. Named points only, straight-line distances, never walking times. Routes: `GET /api/zones/[slug]/osm`, `GET /api/properties/[slug]/osm` (client cannot supply coordinates). Optional `OVERPASS_API_URL` override. Logic: `src/lib/osm-nearby.ts`, fetch/cache: `src/lib/osm-server.ts`. |
| Viewings / appointments | Supabase `appointments` + `agent_availability_windows` / `agent_availability_exceptions` (migration `20261229030000_agent_availability.sql`) | Legacy D1 `Vizionare` is not written by current flows. Availability is agent-declared weekly windows + date exceptions (Europe/Bucharest wall times, own-row/admin RLS); clients read a bounded payload via the `viewing_availability` security-definer RPC (agent names/roles, windows, exceptions, busy ranges — no emails/phones/client data) and slots are generated in `src/lib/viewing-availability.ts` (2h lead time, 14-day horizon, DST-safe). Booking is always a PENDING request an agent confirms; with no declared availability (or pre-migration) it degrades to a preferred date + part-of-day request with `staff_reference` null. Insert guard rejects named staff that are not real active AGENT/ADMIN profiles or intervals outside declared availability. New-request fan-out via `POST /api/viewings/notify` into D1 `AlertNotification` kind `viewing_request`. |
| Transaction case file | Supabase `deal_rooms`, `deal_events`, `deal_document_requirements`, `property_offers` | Documents/signatures: `client_documents`, `document_checklists`, `legal_document_requests`, `signatures`, `document_signers`, `agency_legal_profiles`, `admin_document_templates`. |
| Deal messages | Supabase `deal_messages` + `deal_message_reads` (migration `20261228150000_deal_messages.sql`) | Participant-only thread per case file, same `private.can_access_deal()` boundary; sender enforced by RLS, role snapshot + closed-deal read-only + 30/hour rate limit by trigger; immutable (no client update/delete). Read state is one `last_read_at` marker per participant. Bodies are private: never in timeline (summary entry only), notifications, email, or logs. New-message fan-out via `POST /api/deals/messages/notify` (JWT-verified sender) into D1 `AlertNotification` kind `deal_message`, deduped per (message, email), email honesty as slice 3. Pre-migration the Mesaje section shows an honest unavailable state. Logic: `src/lib/deal-messages.ts`. |
| Leads / CRM | Supabase `leads`, `crm_follow_ups` for account flows; D1 `Lead`, `LeadActivity` for the public contact/lead API routes | Known split — consolidating leads into Supabase is future work; do not add a third path. First-response SLA (migration `20261228160000_lead_sla.sql`): target minutes live in Supabase `platform_settings` (`lead_response_target_minutes`, default 30, admin-only write, authenticated read); each new lead's `response_due_at` is frozen at insert from the setting and existing rows are never rewritten. `first_response_at` is database-stamped only — status leaving NEW, manual assignment, or the `mark_lead_responded` RPC ("Am răspuns"); automatic assignment explicitly does not count, and non-admins cannot write the SLA timestamps. Leads worked before activation keep a null stamp, are labelled "răspuns neînregistrat", and are excluded from median/p90/within-target stats. Logic: `src/lib/lead-sla.ts`. The same migration guards `properties.owner_id`/`agent_id`: non-admins cannot change them after creation (admin assignment only). |
| Favorites + shortlist meta | Supabase `client_favorites` incl. meta columns (migration `20261228140000_shortlist_sync.sql`: status, private note, price snapshot, `meta_updated_at`) + browser-local cache | Signed-in meta syncs across devices (newer `updatedAt` wins; local-only meta uploads once for server favorites). Signed-out / pre-migration: browser-local, labelled as such. Notes are private: owner-only via existing `client_favorites` RLS, never emailed/logged. Demo-listing meta stays browser-local (no server row). Logic: `src/lib/shortlist-sync.ts`. |
| Saved searches, price alerts | Saved searches browser-local; price alerts D1 `PriceAlert` + in-app `AlertNotification` (Phase 5 slice 3) | Runner `POST /api/alerts/run` (shared-secret scheduler or admin manual) matches active criteria alerts against recorded Supabase `property_price_history` events (new listing / entered criteria / price drop, EUR only, no retroactive, deduped by UNIQUE `dedupeKey`, per-user/global caps) and writes in-app notifications read via `/api/notifications`. Email via Resend only when `RESEND_API_KEY` + verified `NOTIFICATION_FROM_EMAIL` are set; otherwise rows record `SKIPPED_NOT_CONFIGURED`, never a fake send. Saved searches persist in Supabase `saved_searches` (slice 4: structured filters + last-check snapshot, RLS own-rows only, browser copy as cache/fallback, dedupe by name+filters). The runner also matches saved searches against recorded price events — but only when `SUPABASE_SERVICE_ROLE_KEY` is set as a Worker secret (private rows cannot be read across users with the anon key); otherwise it reports `savedSearchStatus: not_configured` and visit-time checks remain the mechanism. Setup: `docs/alert-delivery.md`. |
| Agent reviews | Supabase `agent_reviews` (migration `20261229060000_agent_reviews.sql`, 11th queued) | One review per completed viewing, only by that viewing's client, only for a recorded agent who opted into a public profile (Phase 10); `PENDING` until admin moderation approves, then shown on `/agenti/[slug]`. Private appointment feedback is never converted into a public review. Pre-migration the API answers `migration_pending` and no review surface is faked. Logic: `src/lib/agent-reviews.ts`. |
| Weekly digest | No table — computed view over D1 `AlertNotification` | Last-7-days view of the caller's own recorded notifications, generated on visit (`GET /api/notifications/digest`, authenticated); optional own-email send at most once per ISO week, deduped by the recorded digest row. No scheduler sends digests automatically. Demo-listing rows never count. Logic: `src/lib/weekly-digest.ts`. |
| Browser-local only (never server data) | `localStorage` on the user's device | Recent searches, prequalification plan (`pm-prequal-plan`), admin data-quality dismissals, document-template checklist ticks. Labelled device-only in the UI; none of it is synced, emailed or treated as verified. |
| Contact, newsletter | D1/SQLite `ContactSubmission`, `NewsletterSubscription` | Public API routes via `getSafeDb()`. |
| Rate-limit counters | D1 `RateLimitBucket` (self-provisioned idempotently on first use, like the alert tables) | Fixed-window counters keyed `route:windowStart:sha256(ip)` — raw IPs are never stored; expired buckets are deleted opportunistically. All limited routes count here so the limit is global across Worker isolates, not per-isolate. No D1 binding (local dev) → in-memory fallback. D1 present but failing → cost-bearing routes (ai-chat, ai-listing-description, valuation, geocode) fail closed with an honest 503; cheap write routes (contact, newsletter, leads, appointments) fall back to the per-isolate cap rather than losing submissions. Logic: `src/lib/global-rate-limit.ts`. |
| Offers (public API) | D1/SQLite `Offer` | Distinct from Supabase `property_offers` in the case file — same consolidation debt as leads. |
| Coins / rewards | Supabase `coin_redemptions` (+ profile counters) | |
| Admin audit | Supabase `admin_audit_log`; D1 `NotificationLog` for notification attempts | |
| Staff, owner performance | D1/SQLite `StaffMember`, `UserProfile` (legacy) + Supabase profiles | `User`/`Post` Prisma models are template leftovers, unused. |

## Demo data rules

- Demo listings/zones (`src/lib/mock-data.ts`) may be served **only** when
  `NEXT_PUBLIC_DEMO_MODE=1` is set explicitly, or the deployment is
  entirely unconfigured (no Supabase URL/key and no `DATABASE_URL`) — the
  local-preview case `/api/health` reports as `misconfigured`.
  Policy lives in `src/lib/data-source.ts` (`canServeDemoData`).
- A configured deployment whose database query fails answers
  `503 { code: "data_unavailable" }` with a Romanian user-facing message.
  It never substitutes demo content. The one partial exception is
  `/api/properties`: if D1 fails but Supabase returns real listings, those
  are served with `degraded: true`.
- Demo responses carry `demo: true`; demo entries carry `isDemo: true` and
  are badged “Demo” in the UI and excluded from zone evidence statistics.
- Seed/demo rows must never be inserted into the production Supabase or D1
  databases. `prisma/seed.ts` is for local SQLite only.

## Environment contract

Required for a real deployment: `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY` (build-time, inlined into the client
bundle — setting them only as Worker runtime vars is not enough),
D1 binding `DB`. Optional: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_DEMO_MODE`,
server-only integration keys. `/api/health` reports each variable's state
(never its value).
