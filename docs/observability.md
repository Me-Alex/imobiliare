# Observability (Phase 29)

## What exists in the app

- `GET /api/health` — liveness + configuration probe. Returns variable
  **names and states only** (`ok` / `missing` / `invalid`), never values.
  `200` when required config is present, `503` when misconfigured.
- `POST /api/client-errors` — client error reporting from the React error
  boundaries (`src/app/error.tsx`, `src/app/global-error.tsx`).
  Rate-limited via the global D1 limiter (10/min/IP, memory fallback).
  Accepts an allow-list only: boundary kind (`render`/`global`), error
  class name (allow-listed), route template with identifiers replaced by
  `:id` (no query/hash), and the Next.js digest. **Message, stack, IP,
  user agent and any other fields are dropped, never stored.**
  Storage is one D1 row per failure fingerprint with a counter
  (`ClientErrorAggregate`, self-provisioned like `RateLimitBucket`),
  retained 30 days, capped at 500 rows. Without a D1 binding it is
  log-only (scrubbed fields to the Worker log) and says so.
- Admin dashboard → platform health: config names/states, client-error
  aggregate for 30 days (`n=` total + distinct types + most recent), or
  an explicit log-only/unavailable note. Null counts mean "not stored",
  never zero errors.
- Server errors remain `console.error` in route handlers → Cloudflare
  Workers Logs (dashboard → Workers → Logs). There is no Sentry/error
  SaaS; adding one is a vendor + privacy decision for the owner, and the
  allow-list above is the shape any such integration should keep.

## What the app deliberately does not claim

No uptime percentage, latency graph, or "all systems operational" is
computed in-app: a Worker cannot observe its own downtime. Uptime must
come from an external monitor.

## External uptime monitor — owner setup (manual, ~10 minutes)

1. Pick a monitor (e.g. UptimeRobot, Better Stack, or Cloudflare Health
   Checks if the domain is on Cloudflare). Any is fine; this repo does
   not depend on the choice.
2. Create an HTTPS monitor for `https://<production-domain>/api/health`
   every 1–5 minutes. Alert condition: HTTP status != 200 (a `503` means
   required configuration is missing/invalid, not just "down"), or
   keyword `"status":"ok"` absent from the body.
3. Add a second, plain-HTTPS monitor for the homepage `/` (catches
   rendering/CDN failures the health probe would miss).
4. Route alerts to an inbox/phone that is actually watched; send a test
   alert and confirm delivery before relying on it.
5. Optional: a TLS-certificate expiry alert (most monitors offer it).
6. After the first deploy, verify once by hand: `curl -i
   https://<production-domain>/api/health` returns `200` and no values,
   and the admin dashboard health card shows config states plus the
   client-error aggregate state (`d1`, not `log-only`).

Do not point the monitor at authenticated/admin routes, and do not put
secrets in monitor URLs — `/api/health` needs none.
