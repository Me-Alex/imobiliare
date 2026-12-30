# Agent API keys + webhooks (Phase 48)

Scoped API keys and signed webhooks for AGENT/ADMIN accounts, managed
in Profil → API și webhook-uri. Source of truth:
`src/lib/agent-api.ts` (pure rules), `src/lib/agent-api-server.ts`
(key auth + delivery), routes under `src/app/api/agent-api/`.

## API keys

- Format `hqs_live_…` (32 random bytes). **Only the SHA-256 hash is
  stored**; the raw key is returned exactly once at creation and
  cannot be recovered or re-shown. The hash column is not selectable
  by the authenticated role at all (column grants in the migration).
- Scopes: `listings:read` (own assigned listings), `viewings:read`
  (own upcoming viewings — property title, times, status; never
  client name/email/phone or notes). No write scopes exist.
- Expiry is mandatory: 30/90/180/365 days, no never-expiring keys.
  Max 10 active keys per account. Revocation is immediate (the
  database RPCs check `revoked_at`/expiry/owner-active on every
  call) and keeps the row for audit (prefix, scopes, last used).
- Own-only RLS with no admin override: nobody creates, lists or
  revokes a colleague's key.
- Creation is rate-limited (20/hour/account).

## v1 endpoints

Authenticate with `Authorization: Bearer hqs_live_…`. Unknown,
malformed, revoked and expired keys all answer the same
`401 {"error":"invalid_api_key"}` (no oracle); a valid key missing
the route's scope answers `403 {"error":"insufficient_scope"}`.

| Endpoint | Scope | Returns |
| --- | --- | --- |
| `GET /api/agent-api/v1/me` | any valid key | agent id, scopes, key expiry |
| `GET /api/agent-api/v1/properties?limit=50` | `listings:read` | own assigned listings (id, slug, title, status, transaction type, price, currency, zone, city, updated_at); limit capped at 100 |
| `GET /api/agent-api/v1/viewings?limit=50` | `viewings:read` | own viewings, next 90 days, title/times/status only; limit capped at 100 |

Rate limits (D1 fixed-window counters, hashed bucket keys; memory
fallback only when no D1 binding exists): **120 requests/minute per
API key** and 300/minute per client IP across the v1 surface.
Exceeding either answers `429` with `Retry-After`.

Scope, ownership, revocation and expiry are re-enforced inside the
`agent_api_properties` / `agent_api_viewings` RPCs (the key hash is
presented again), so a handler bug cannot widen access.

## Webhooks

- Endpoints are https URLs, max 10 per account, with event
  subscriptions (`ping`, `lead.created`, `viewing.booked`,
  `listing.status_changed`) and a signing secret `whsec_…` shown
  exactly once.
- **Automatic event dispatch is not active yet.** Subscriptions are
  stored so endpoints can be prepared; the only real delivery today
  is the manual test ping from the profile panel. Nothing in the UI
  or API claims an event was sent automatically. Wiring emitters
  (lead/viewing/listing flows) plus a retry/queue decision is a
  separate, explicit step.
- Test ping: one signed POST, exactly one attempt, no retries, 5s
  timeout, redirects reported but never followed. `delivered` means
  the receiver answered 2xx. The attempt (status code or error kind
  + duration; never the response body) is recorded in
  `agent_webhook_deliveries`; if recording fails the response says
  `recorded: false`. Ping is rate-limited (30/hour/account).

### Signing

Headers: `X-HQS-Event`, `X-HQS-Delivery` (unique id),
`X-HQS-Signature: t=<unix-seconds>,v1=<hex>`, where `v1` is
HMAC-SHA256 with your signing secret over the string
`"<t>.<raw request body>"`. Verify by recomputing over the raw body
(not re-serialised JSON), comparing in constant time, and rejecting
timestamps more than 300 seconds from your clock (replay window).
`verifyWebhookSignature` in `src/lib/agent-api.ts` is the reference
implementation; payload shape is `{id, event, createdAt, data}`.

### SSRF guards + residuals

Webhook URLs are validated at creation and again before every
delivery: https only, port 443 only, no embedded credentials, no
localhost/internal suffixes (`.local`, `.internal`, …), no
private/loopback/link-local/CGNAT/multicast/reserved IP literals
(IPv4 and IPv6, including IPv4-mapped forms), no bare intranet
hostnames. Redirects are never followed, so a public URL cannot
bounce the delivery to an internal one.

Residuals, stated rather than hidden:

- A public hostname can still resolve to a private address (DNS
  rebinding); Workers `fetch` cannot pin DNS resolution. The
  mitigations above (https, no redirects, timeout, response body
  discarded, status-only recording) bound the impact, but this is
  not a proof against rebinding.
- Signing secrets are stored in the database (signing requires the
  secret; it cannot be hash-only). They are not selectable through
  the table API and only an own-only RPC hands a secret to the
  server delivery path, but there is no app-level encryption/KMS
  yet. Anyone with raw database access could read them — treat
  database access accordingly, and rotate by deleting/recreating
  the webhook if a secret is suspected leaked.

## Migration + grace

`20261230090000_agent_api_keys_webhooks.sql` — the **23rd queued**
migration, idempotent (create-if-not-exists, drop-and-recreate
own-only policies, column grants, `create or replace` RPCs). Grace:
before it is applied, management and v1 routes answer
`503 agent_api_not_activated` / the not-activated message, the
profile panel shows the same state, and nothing is stored anywhere
as a substitute. Applying it creates no keys, webhooks or
subscriptions for anyone.
