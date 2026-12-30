# Alert delivery setup (Phase 5 slice 3)

Price alerts now have a real producer: a runner matches active criteria
alerts (D1 `PriceAlert`) against recorded price changes (Supabase
`property_price_history`, slice 2) and writes in-app notifications
(D1 `AlertNotification`, shown in the header bell). Email is sent only
when a provider is fully configured; otherwise each notification records
`SKIPPED_NOT_CONFIGURED` and the UI says email is not configured.

## Prerequisites

1. Apply the slice 2 migration in Supabase
   (`supabase/migrations/20261228130000_property_price_history.sql`).
   Until then the runner reports `price_history_unavailable` and creates
   nothing — by design, not an error.
2. Deploy the app (the runner route must exist in production).

No D1 migration step is needed: the runner creates `AlertNotification`
and `NotificationLog` idempotently (`CREATE TABLE IF NOT EXISTS`) and adds
the missing `PriceAlert.userId` column when absent. Rollback: drop those
two tables; alerts and listings are untouched.

## Environment variables (names only — set values as Worker secrets)

| Variable | Purpose |
| --- | --- |
| `ALERT_RUN_SECRET` | Shared secret the scheduler presents in header `x-alert-run-secret`. Generate a long random value. Unset = scheduler cannot run it; signed-in admins still can ("Rulează verificarea acum" in Admin → Mesaje și abonamente). |
| `RESEND_API_KEY` | Resend API key (email provider already wired in `src/lib/notifications.ts`). |
| `NOTIFICATION_FROM_EMAIL` | Verified Resend sender, e.g. `HQS Imobiliare <alerte@domeniul-tau.ro>`. The domain must be verified in Resend (SPF/DKIM) or sends fail and are recorded `FAILED`. |
| `NEXT_PUBLIC_SITE_URL` | Used for listing links inside emails. |

Set Worker secrets with `wrangler secret put <NAME>` (never commit values).

Email provider choice: Resend was already the wired provider, so it stays
the default behind `emailDeliveryState()`. Alternatives (Postmark, Brevo,
SES, SMTP) would each need a small sender implementation; the matcher,
notifications and recording do not change. Do not set only one of the two
email variables — delivery stays honestly "not configured" until both exist.

## Scheduling the runner

The OpenNext Worker has no verified `scheduled` handler wiring, so
`wrangler.toml` deliberately declares **no** cron trigger (a trigger
without a handler can break deploys). Pick one external scheduler;
hourly is plenty (per-user cap 5 notifications/run, dedup makes overlaps
and retries safe):

- **GitHub Actions** (add manually — the GitHub App cannot push workflow
  files): a scheduled workflow that runs
  `curl -fsS -X POST -H "x-alert-run-secret: $ALERT_RUN_SECRET" https://<site>/api/alerts/run`
  with the secret stored as an Actions secret.
- **Any cron service** (e.g. cron-job.org): POST to `/api/alerts/run`
  with the `x-alert-run-secret` header, hourly.
- **Cloudflare Cron Trigger on a separate tiny Worker** that fetches the
  same URL with the header — only if you prefer staying inside Cloudflare.

Response is a JSON report (`status`, counts, `emailConfigured`); a
non-`ok` status names the missing prerequisite instead of failing silently.

## Semantics worth knowing

- Criteria alerts only (zone/type/rooms/price range, EUR). Events:
  newly published matching listing, price change entering the criteria,
  recorded price drop while matching. Increases, currency switches,
  demo/unpublished listings and changes before the alert was created
  never notify; an already-met target waits for the next recorded change.
- One notification per (alert, recorded change), enforced by a UNIQUE
  dedupe key. Caps defer, never drop: deferred matches are retried on
  later runs while inside the 30-day / 1000-row history window.
- Saved searches persist in Supabase and are matched server-side only
  when `SUPABASE_SERVICE_ROLE_KEY` is set (see below); otherwise they
  remain visit-time checks.
- Deactivation is login-required (alerts panel); emails link there.
  There is no unauthenticated unsubscribe mutation.

## Saved-search matching (Phase 5 slice 4)

Saved searches live in Supabase `saved_searches` (RLS own-rows only).
The runner matches them against recorded price events (new match /
price drop, EUR only, deduped `ss:{searchId}:{historyId}`, separate
caps) **only when `SUPABASE_SERVICE_ROLE_KEY` is set** as a Worker
secret — private rows cannot be read across users with the anon key,
and no anon-readable RPC is offered (it would leak everyone's criteria).
Without the key the run report says `savedSearchStatus:
"not_configured"` and saved searches remain visit-time checks in the
account page. Apply migration
`supabase/migrations/20261228140000_shortlist_sync.sql` first; until
then the status is `migration_pending`. The service-role key bypasses
RLS: treat it like a database password, rotate if exposed, and never
expose it as a `NEXT_PUBLIC_*` variable.

Per-search alert mode (Phase 23): each saved search is `runner`
(default, previous behaviour) or `visit-only` (runner skips it; the
owner checks manually on the saved-searches page). There is no
daily/weekly option because no such scheduler exists. The mode lives in
`saved_searches.alert_preference` (migration
`20261229080000_saved_search_alert_preference.sql`, 13th in the queue);
until it is applied the runner retries without the column, treats every
search as `runner`, and reports
`savedSearchAlertPreferenceMigrationPending: true` plus
`savedSearchVisitOnlySkipped`. Details: `docs/saved-search-sharing.md`.

## Weekly digest (Phase 12)

`GET /api/notifications/digest` (authenticated, own account) computes a
last-7-days view over the caller's recorded `AlertNotification` rows on
visit — there is no digest scheduler and nothing is sent automatically.
`POST` sends that digest to the caller's own email through the same
sender, at most once per ISO week (deduped by the recorded digest row);
unconfigured email records `SKIPPED_NOT_CONFIGURED`, an empty digest is
neither sent nor recorded, and the `weeklyDigest` profile toggle gates
sending. No new environment variable or migration is involved.
