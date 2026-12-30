# Admin audit log viewer (Phase 39)

Admin → Jurnal de audit. Real rows only, from the two audit tables
that exist; nothing is synthesized, backfilled or merged from domain
event tables (`deal_events`, `document_events`, `appointment_events`,
`legal_document_request_events`, `property_price_history`, coin
ledger — product history, not an admin audit trail).

## Sources and writers (inventory)

| Source | Table | Writer | Actor stored |
| --- | --- | --- | --- |
| `admin` | `admin_audit_log` | Only `writeAudit` in `POST/PATCH /api/admin/dashboard`, after the mutation, **best-effort** (insert failure is console-logged, action stands) | Admin email |
| `document` | `document_audit_log` (migration `20260725190005`) | **None** — no app code and no migration trigger inserts into it | `performed_by` UUID (never populated today) |

Admin actions actually written: `UPDATE_USER`, `UPDATE_PROPERTY`,
`REVIEW_TRUST`, `RESOLVE_REDEMPTION`, `SET_LEAD_SLA`, `DELETE_LEGACY`,
`TOGGLE_ALERT`. Document actions allowed by the CHECK constraint:
`VIEW`, `DOWNLOAD`, `VERIFY`, `REJECT`, `DELETE` — allowed, not
recorded.

`admin_audit_log` predates the migration history (no CREATE TABLE
until Phase 39); its columns are inferred from the writer/reader.
Migration `20261230050000_admin_audit_log_viewer.sql` (19th in the
apply queue) is idempotent: create-if-absent, indexes, RLS enabled
with admin-only select/insert policies created only if missing
(existing policies untouched), grants mirroring
`20260718110000`. Note: until RLS is enabled on a legacy table that
grants `select` to `authenticated`, any signed-in user could read it
directly via PostgREST — the migration closes that when no other
policy exists. The viewer works without the migration if the table
already exists; if it is absent the API returns 503 naming the file,
never an empty fake log.

## Coverage gaps (also shown in the UI)

- Document view/download/verify/reject/delete are **not recorded**
  (`document_audit_log` has no writer) — the document source is
  normally empty, and the empty state says why.
- Virtual-tour moderation (`PATCH /api/admin/virtual-tours`) and
  agent-review moderation (`moderate_agent_review` RPC) do not write
  audit rows.
- Audit writes are not transactional with the mutation.
- Direct Supabase/SQL changes, auth events and non-admin user actions
  do not appear.

## API

`GET /api/admin/audit-log` — admin-only (`requireAdmin`: bearer auth,
active profile, `is_admin_user` RPC; classified `admin` in the authz
inventory test). RLS is a second layer, not the only one.

Filters: `source=admin|document`, `actor` (admin: case-insensitive
email substring, ILIKE-escaped; document: exact UUID, anything else
is a 400), `action` (normalized uppercase; known actions offered in
the UI, other well-formed actions accepted so legacy rows stay
findable), `from`/`to` inclusive UTC calendar days, `page`,
`pageSize` (default 25, max 100).

Pagination basis: `total` is the exact filtered row count in the
source table (`count: 'exact'`), order `created_at desc, id desc`
(`performed_at` for documents) for stable pages. The response carries
the basis text; the UI prints it verbatim.

`format=csv` exports the filtered set (newest first, cap 5,000 rows)
with `X-Audit-Total` / `X-Audit-Exported` / `X-Audit-Truncated`
headers — truncation is reported in the UI toast, never silent. Cells
use the Phase 36 `escapeCsvCell`: formula-injection guard
(`= + - @ | %` after optional whitespace, leading tab/CR) plus RFC
4180 quoting, BOM + CRLF.

## Privacy

Actor is the only personal identifier exposed. `ip_address` and
`user_agent` are never selected. `details`/`metadata` pass an
allowlist of scalar keys (`status`, `decision`, `role`,
`previousRole`, `previousStatus`, `previousActive`, `isActive`,
`active`, `minutes`, `agent_id`, `published_at`, `updated_at`);
everything else — free-text notes (incl. rejection reasons), emails,
names, nested objects — is dropped and listed by key name in
`redactedKeys` / the CSV `redacted_keys` column, so redaction is
visible rather than silent. Responses are `Cache-Control: no-store`.
