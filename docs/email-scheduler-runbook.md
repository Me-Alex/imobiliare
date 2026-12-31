# Email + scheduler runbook (Phase 76, preparation)

Status: **prepared, awaiting operator decisions — no provider chosen
by this phase, no email sent, no scheduler created.** Until the steps
below are done, notifications/digest are in-app only and the UI says
so; that honest state is the current production behaviour, not a bug.

Semantics reference: [`alert-delivery.md`](alert-delivery.md) (matcher,
caps, dedupe, saved-search modes, weekly digest). This runbook is only
the operator sequence to turn the existing code on.

## What already exists (inventoried, unchanged)

- Sender `sendEmail` (`src/lib/notifications.ts`) → Resend, gated by
  `emailDeliveryState()` (`src/lib/alert-delivery.ts`): both
  `RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` or delivery records
  `SKIPPED_NOT_CONFIGURED`. Half-configured = off, labelled.
- Runner `POST /api/alerts/run`: header `x-alert-run-secret` matching
  `ALERT_RUN_SECRET` (constant-time, fail-closed when unset) or a
  signed-in admin manual run. Idempotent (dedupe keys), per-user cap.
- Saved-search server matching only with `SUPABASE_SERVICE_ROLE_KEY`
  (bypasses RLS — Worker secret only, never `NEXT_PUBLIC_*`); without
  it, saved searches are visit-time checks and labelled as such.
- No wrangler cron trigger, deliberately: the OpenNext Worker has no
  verified `scheduled` handler, and a trigger without a handler can
  break deploys. Scheduling is external (below).

## Repo-side check (names only, sends nothing)

```sh
bun run check:email-scheduler          # add --json for machine output
```

Exit 1 only on a blocker (currently: malformed sender format).
`configured_unverified` means present and well-formed in that
environment — it does **not** prove the provider account, the verified
domain, or that a scheduler calls the endpoint.

## Operator steps, in order

1. **Choose the provider.** Resend is wired; Postmark/Brevo/SES/SMTP
   each need a new sender implementation behind `emailDeliveryState()`
   first (separate approved change). Record the choice here when made.
2. **Verify the sending domain** in the provider (SPF + DKIM, DMARC
   recommended). The sender domain in `NOTIFICATION_FROM_EMAIL` must
   be that verified domain. This is separate from verifying the
   `contact@hqsimobiliare.ro` inbox (`legal-launch.md`).
3. **Set Worker secrets** (never commit, never paste in chat):
   `RESEND_API_KEY`, `NOTIFICATION_FROM_EMAIL`
   (e.g. `HQS Imobiliare <alerte@<verified-domain>>`), and
   `NEXT_PUBLIC_SITE_URL` to the canonical origin so email links are
   not workers.dev links. Set both email variables or neither.
4. **Generate the scheduler secret**: a long random value (≥32 chars)
   as Worker secret `ALERT_RUN_SECRET`. The same value goes into the
   scheduler's secret store — nowhere else.
5. **Create the scheduler**: `POST https://<site>/api/alerts/run`,
   header `x-alert-run-secret: <secret>`, **hourly** (plenty: caps
   defer, dedupe makes overlaps/retries safe). Options: a manually
   added GitHub Actions scheduled workflow (the GitHub App cannot push
   workflow files — add it in the UI, secret as an Actions secret), a
   cron service, or a separate tiny Cloudflare Worker with a Cron
   Trigger fetching the same URL. Pick one; two schedulers are safe
   but pointless.
6. **Decide on `SUPABASE_SERVICE_ROLE_KEY`**: set it only if you
   accept server-side saved-search matching with an RLS-bypassing key.
   Without it, criteria alerts still run and saved searches stay
   visit-time (labelled).
7. **Verify live, then report back**: one scheduler run returns a JSON
   report (`status`, counts, `emailConfigured`); a non-`ok` status
   names the missing prerequisite (e.g. price-history migration not
   applied → `price_history_unavailable`, nothing created). Then one
   real email to your own inbox (weekly-digest POST from your account,
   or wait for a genuine alert match — do not fabricate a listing to
   force one). Check SPF/DKIM pass in the received headers.
8. **Prerequisites that gate real sends**: the site deployed with this
   code, price-history migration applied
   (`20261228130000_property_price_history.sql`, queue #2), and real
   published listings + real alerts. No step here creates any of those.

## Failure honesty

- Provider rejects a send → recorded `FAILED` with the provider
  message; nothing retries silently or claims success.
- Scheduler stops calling → alerts simply wait for the next run inside
  the 30-day/1000-row history window; the admin manual run remains.
- Rotating `ALERT_RUN_SECRET` = update Worker secret + scheduler
  secret together; the old value fails closed immediately.
