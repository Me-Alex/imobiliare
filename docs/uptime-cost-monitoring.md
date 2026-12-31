# Uptime + cost monitoring (Phase 99 — preparation only)

Status: **prepared, awaiting user. No external monitor has been
created and no uptime figure exists or is claimed anywhere in the
app.** A Worker cannot observe its own downtime.

## Health endpoint depth audit (verified in code)

| Surface | Depth | Proves | Does not prove |
| --- | --- | --- | --- |
| Public `GET /api/health` | `config-only` (labelled in the response) | Worker runs; required env names present/valid (200) or not (503) | Supabase/D1 answer; pages render; email sends |
| Admin dashboard health card | `config+dependency-probes` (Phase 99) | Config states + real timeout-bounded (3s) probes: Supabase Auth health, D1 `SELECT 1`; client-error aggregate (30d) | Uptime over time; cost; third-party quotas |
| `scripts/smoke-live.ts` | manual post-deploy check | Health, sitemap, OG basics at run time | Anything between runs |

Public deep probing is deliberately not offered: unauthenticated
dependency hammering + state disclosure. Dependency probes are
admin-only.

## External monitor runbook (owner setup)

Extends docs/observability.md (Phase 29); do it after first deploy:

1. Pick a monitor (UptimeRobot / Better Stack / Cloudflare Health
   Checks — owner choice, repo does not depend on it).
2. Monitor A: `https://<production-domain>/api/health` every 1–5
   min; alert on status != 200 or body missing `"status":"ok"`.
   Remember its depth: config-only.
3. Monitor B: homepage `/` plain HTTPS (rendering/CDN failures).
4. Optional Monitor C: a listing/catalog page keyword check.
5. TLS expiry alert on the production domain.
6. Alerts to a watched inbox/phone; send a test alert and confirm
   receipt before relying on it. Record monitor name + date here.
7. Review monthly: downtime incidents vs deploys; only then may an
   uptime figure be quoted, sourced from the monitor, with window.

## Cost visibility checklist (names only — no prices recorded here)

Check each dashboard monthly; set provider-side budget/usage alerts
where offered (thresholds are owner decisions):

- [ ] Cloudflare: Workers requests/CPU, D1 reads/writes/storage,
      Workers Builds minutes. Dashboard → Workers & Pages → metrics;
      billing alerts if available on the plan.
- [ ] Supabase: database size, egress, storage (4 buckets), auth
      MAU, plan limits + backup/PITR scope (see
      docs/backup-restore-runbook.md). Dashboard → Usage.
- [ ] Resend (when configured): emails sent vs plan quota, bounce/
      complaint rates. `RESEND_API_KEY` / `NOTIFICATION_FROM_EMAIL`.
- [ ] AI provider (`ZAI_API_KEY`): token usage; routes are
      rate-limited fail-closed (docs/abuse-quotas.md) but quota is
      still spend.
- [ ] Twilio (`TWILIO_*`, only if SMS ever enabled): currently a
      stub path — confirm no spend while unconfigured.
- [ ] Routing/geocoding: `OSRM_API_URL`, `NOMINATIM_BASE_URL`,
      `OVERPASS_API_URL`, `NEXT_PUBLIC_MAP_TILE_URL` — public
      endpoints today; production self-host/commercial decision is
      already an open go-live item, and its cost belongs here.
- [ ] Domain + DNS registrar renewal; GitHub plan/Actions minutes.
- [ ] Signing vendor (when chosen, Phase 91): per-envelope cost —
      undecided, nothing to monitor yet.

No cost figure is displayed in-app: the app cannot read provider
billing, and inventing one would be fake. This checklist is the
visibility mechanism until the owner wires provider alerts.
