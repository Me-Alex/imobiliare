# Environment variables

Inventory of every `process.env.*` read in `src/`, `scripts/`, `e2e/` and
the config files, reconciled 2026-12-29 (Phase 6 slice 1). Names only —
never commit values. `GET /api/health` reports the state (`ok` /
`missing` / `invalid`) of the runtime variables below, never values.

**Build-time vs runtime:** `NEXT_PUBLIC_*` values are inlined into the
client bundle at build time. Setting them only as Worker runtime vars
(`wrangler.toml [vars]` or dashboard) is not enough — they must also be
present in the builder: GitHub Actions variables for the Actions deploy
path, or Workers Builds build variables for that path.

## Required in production

| Variable | Read in | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `src/lib/supabase.ts`, health check | Public project URL. Missing/invalid → `/api/health` 503. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `src/lib/supabase.ts`, health check | Publishable key only, never a secret/service-role key. |

## Public / build-time

| Variable | Read in | Unset behaviour |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `src/lib/seo.ts`, layout, robots, alert emails | Falls back to the `workers.dev` origin; invalid values also fall back. Set when a custom domain goes live. |
| `NEXT_PUBLIC_MAP_TILE_URL` | map components | Public OSM tile endpoint. |
| `NEXT_PUBLIC_DEMO_MODE` | `src/lib/data-source.ts` | Demo catalogue only when nothing is configured. Leave unset in production. |
| `NEXT_PUBLIC_SUPABASE_IMAGE_TRANSFORMS` | `src/lib/responsive-image.ts` | `1`/`true` enables Supabase Storage responsive photo variants (srcset). Enable only after verifying transformations work on the project/plan; unset serves originals, failed variants retry the original (Phase 118). |
| `NEXT_PUBLIC_ENABLE_DEV_PREVIEWS` | `src/app/dev/layout.tsx` | `/dev/*` returns 404. Staging only; never set in production. |
| `NEXT_PUBLIC_OUTPUT_EXPORT` | `next.config.ts` | Legacy static-export switch; not used by the Workers deploy. Leave unset. |

## Server-only, optional (absent = feature off, UI says so)

| Variable | Feature |
| --- | --- |
| `DATABASE_URL` | Prisma/SQLite local + D1 fallback detection. CI sets `file:./dev.db` for builds. |
| `ZAI_API_KEY`, `ZAI_API_URL`, `ZAI_MODEL` | AI chat. Worker secret for the key. |
| `RESEND_API_KEY` + `NOTIFICATION_FROM_EMAIL` | Notification email; both required, sender must be verified. |
| `ALERT_RUN_SECRET` | Scheduler auth for `POST /api/alerts/run`; unset = admin-only manual run. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side saved-search matching. Bypasses RLS — Worker secret only, user's explicit decision. |
| `CRM_TEAM_EMAILS` | Comma-separated recipients for new-lead alert emails. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | SMS; all three required. |
| `OVERPASS_API_URL` | OSM nearby-data endpoint override (default: public Overpass). |
| `NOMINATIM_BASE_URL` | Geocoder endpoint override (default: public Nominatim). |
| `OSRM_API_URL` | Routing endpoint override (default: public OSRM demo — non-commercial fair use only; production needs self-hosted/commercial, see docs/commute.md). |
| `SIGNING_PROVIDER` | `internal` (default, click-to-sign SIMPLE) or `external` (eIDAS vendor). Unknown value = signing unavailable (fail-closed). |
| `SIGNING_PROVIDER_NAME`, `SIGNING_API_KEY`, `SIGNING_WEBHOOK_SECRET` | All required when `SIGNING_PROVIDER=external`; see docs/signing-provider.md. Worker secrets only. |

## Deploy credentials (not read by the app)

| Name | Where | Notes |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | GitHub Actions secret | Fresh token only; never paste in chat. |
| `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions variable | |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | GitHub Actions variables | Mapped to the `NEXT_PUBLIC_*` names at build time in `deploy-cloudflare.yml`. |

## Test-only (never set on the Worker)

`AUTH_SMOKE_ACCOUNTS`, `AUTH_SMOKE_PASSWORD` (`scripts/check-auth.mjs`,
credential-gated e2e specs), `AUTH_TEST_BASE_URL` (Playwright base URL),
`AUTH_ADMIN_EMAIL` and the `*_CAPTURE` flags (opt-in e2e specs).
