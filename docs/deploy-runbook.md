# Deploy runbook (Phase 71 — preparation; NOT deployed)

Status when written: the live Worker still serves the pre-redesign
build. Nothing in this document has been executed by Muse; every step
below is a manual user action. **Merged is not live, and this runbook
existing is not a deploy.**

Related: [`environment.md`](environment.md) (variable inventory, names
only), [`migrations-apply.md`](migrations-apply.md) (Phase 72),
[`token-rotation.md`](token-rotation.md) (Phase 74),
[`demo-cleanup.md`](demo-cleanup.md), [`legal-launch.md`](legal-launch.md).

## 0. Preflight (repo-side, safe to run anytime)

```bash
bun install
bun run check:go-live        # names-only readiness; exit 1 on blockers
bun run check:migrations     # 29-file queue validator (Phase 72)
bun run lint && bun run test
bun run cf:verify            # OpenNext build + wrangler deploy --dry-run
```

`check:go-live` reads the process environment, so run it with the same
`NEXT_PUBLIC_*` values the builder will use if you want the env checks
to mean anything. It prints variable names only, never values, and it
cannot see any dashboard — a green run means "no repo-side blockers",
not "deployed".

Known pre-existing noise (do not chase it during deploy): typecheck has
a known Prisma-baseline error count; compare against the last phase
report instead of expecting zero.

## 1. Before any new credential: rotate the exposed tokens

Revoke/rotate the GitHub and Cloudflare tokens pasted in chat on
2026-12-27 first, per [`token-rotation.md`](token-rotation.md). Create
only fresh, least-privilege credentials below, store them only in the
provider secret stores, and never paste them in chat.

## 2. Pick exactly ONE deploy path

Running both paths races two deploys against the same Worker
(`hqs-imobiliare`, per `wrangler.toml`). Decide, then disable/ignore
the other.

### Option A — GitHub Actions (`.github/workflows/deploy-cloudflare.yml`)

1. GitHub → Actions: open the latest `deploy-cloudflare` run on `main`
   and note where it stops (quality job vs deploy job). If the
   workflow file in the repo is not yet the carried version, apply
   that workflow diff manually in the GitHub UI first — the GitHub
   App connection cannot push workflow files.
2. Repository secret: `CLOUDFLARE_API_TOKEN` (fresh, Workers-deploy
   scope only).
3. Repository variables: `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_URL`,
   `SUPABASE_ANON_KEY` (mapped to the `NEXT_PUBLIC_*` names at build
   time; publishable key only, never service-role).
4. Push/merge to `main` (separate approval) or re-run the workflow.
5. Confirm the **deploy** job passes, not just `quality`.

### Option B — Cloudflare Workers Builds (dashboard)

1. Workers & Pages → `hqs-imobiliare` → Settings → Builds.
2. Root directory `/`, production branch `main`, Node 22+.
3. Build command: `bun run cf:build`
4. Deploy command: `bunx wrangler deploy --keep-vars`
   (not `bun run cf:deploy` — that builds twice; never bare
   `wrangler deploy` without the build, which ships nothing new).
   `--keep-vars` preserves dashboard-managed vars/secrets.
5. Build variables: `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`.
   `NEXT_PUBLIC_*` are inlined at build time, so `wrangler.toml`
   `[vars]` alone do not configure the client bundle.
6. Do **not** set `NODE_ENV=production` as a build variable and do not
   pin `NODE_VERSION` below 22; set `BUN_VERSION=1.3.6` if the
   dashboard Bun is older (repo pins `bun@1.3.6`).
7. If it still fails, the first error line of the build log is the
   deciding evidence — repo-side CI running the identical build green
   points at dashboard configuration, not code.

Worker secrets (either path, dashboard/`wrangler secret`, names only):
`ZAI_API_KEY`, and only if you decide to enable them
`RESEND_API_KEY`, `ALERT_RUN_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`
(bypasses RLS — explicit decision), signing/Twilio secrets. See
[`environment.md`](environment.md) for what each unlocks. Never put
secrets in `wrangler.toml [vars]` or `NEXT_PUBLIC_*` names;
`check:go-live` blocks on secret-shaped names in `[vars]`.

## 3. Order relative to migrations

Code tolerates every queued migration being absent (honest
unavailable / `migration_pending` states), so deploy and migration
apply can happen in either order. Recommended: deploy first, smoke
(§4), then apply migrations per
[`migrations-apply.md`](migrations-apply.md) and re-smoke the
migration-gated features. Do not apply migrations to "fix" a failing
deploy — they are unrelated failure domains.

## 4. Post-deploy smoke (exact)

- [ ] Home page shows the typographic hero + zone index (not the old
      Unsplash hero) — proves the new build is actually serving.
- [ ] `GET /api/health` → `200`, required checks `ok` (names only).
      `503` = misconfigured deployment, fix env before anything else.
- [ ] `/opengraph-image` renders (share cards; first-deploy check).
- [ ] Catalog filters are URL-backed; Back/Forward restores them; a
      zone page and a listing page render with real data.
- [ ] `/termeni` and `/confidentialitate` still show their DEMO /
      `[DE COMPLETAT]` draft state until legal text lands
      ([`legal-launch.md`](legal-launch.md)) — expected, not a bug.
- [ ] Sign-in works; Supabase auth allow-list contains
      `/login?auth_callback=google` and `/login?auth_callback=email`
      for the deployed origin.
- [ ] `bun run check:auth` with `NEXT_PUBLIC_SUPABASE_URL`,
      `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` set to
      the deployed origin (read-only apart from optional demo-account
      sessions; never prints credentials).
- [ ] Anonymous requests to protected APIs are rejected (covered by
      `check:auth`).

## 5. If the deploy goes wrong

- Build fails in dashboard but `bun run cf:verify` passes locally:
  dashboard build configuration (commands/variables/versions in §2B),
  not code. Compare settings before changing the repo.
- Deploy succeeds but `/api/health` is `503`: required env missing in
  the builder/runtime; names are in the health response.
- New build serves but misbehaves: redeploy the previous known-good
  commit through the same single path (or the dashboard's deployment
  rollback if offered), then verify §4 again. Migrations already
  applied are additive/idempotent and do not need rolling back for a
  code rollback; pre-migration grace works in both directions.
- Never "fix" a deploy by pasting a token into chat or committing a
  secret; rotate instead ([`token-rotation.md`](token-rotation.md)).
