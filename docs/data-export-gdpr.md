# Data export & deletion request (Phase 69)

Account tab of the profile page (`/cont/profil` → „Cont și date”):
GDPR JSON export of the authenticated user's own data, plus an
account-deletion **request** flow. General information only, not
legal advice; the privacy notice (`/confidentialitate`) remains a
labelled DEMO placeholder until real legal facts are supplied.

## Export — `GET /api/account/data-export`

- Authenticated (`requireAuthenticatedAccount`), rate-limited per
  account (5/hour, global D1 counter, memory fallback). Download is
  `hqs-datele-mele-YYYY-MM-DD.json`, `Cache-Control: no-store`.
- Every Supabase query runs on the caller's client (RLS) with an
  explicit ownership filter; no service-role reads. Sections:
  profile + preferences, favorites/shortlist, saved searches,
  notification preferences, tenant profile, viewings booked as
  client, offers created by the user (no client name/email), deal
  messages **sent by** the user, own listings, document metadata,
  reviews written by the user, API-key/webhook metadata,
  in-app notifications (D1, by account email), deletion requests.
- The file starts with a manifest: per-section status
  (`ok` / `partial` / `unavailable`), row counts, scope description,
  explicit exclusions, and `complete: false` unless every section is
  `ok`. Pre-migration tables/columns and query failures are
  `unavailable` with a reason — never silently empty. Sections are
  capped at 1000 rows; hitting the cap is `partial`.
- Excluded, and stated in the manifest: other people's data (deal
  counterparties' messages, an agent's CRM clients/leads, clients'
  viewings), document file contents/storage paths/checksums,
  secrets (passwords, API-key hashes, webhook signing secrets,
  share/calendar tokens), browser-local data, and public-form
  records (contact/newsletter/leads without an account).
- Secret-shaped fields are stripped recursively
  (`src/lib/data-export.ts`) even if a future select returns them.
- This replaces the old client-side profile-only JSON download,
  which silently omitted everything else.

## Deletion request — `GET|POST /api/account/deletion-request`

- Request only. POST (typed confirmation „ȘTERGE CONTUL”, optional
  reason ≤1000 chars, 5/hour per account) inserts one `PENDING` row
  in `account_deletion_requests`; it deletes nothing and answers
  `deleted: false` with the manual-review notice. Retention
  obligations / legal holds may delay or limit erasure; the outcome
  is communicated by account email.
- Migration `20261231020000_account_deletion_requests.sql` (29th in
  the manual queue, idempotent): own-row select/insert RLS (insert
  only as `PENDING`), admin read/update for review, no API delete
  policy, partial unique index for one open request per account,
  and an insert trigger audit-logging `ACCOUNT_DELETION_REQUESTED`
  into `admin_audit_log` (status only, never the free-text reason).
- Pre-migration: GET/POST answer 503 `migration_pending` stating no
  request was recorded; a duplicate open request answers 409.
- No admin review UI yet: review is a manual database/admin process
  until a later phase builds one. The user sees their request
  status in the profile account tab.

## Verification

Unit tests in `src/lib/data-export.test.ts` cover manifest
completeness, sanitization, missing-schema detection, confirmation
validation, and source-level scoping guards (auth, per-account rate
limit, no service role, no secret selects, deletion route deletes
nothing). Routes are classified `authenticated` in the authz
inventory test. No live database was touched.
