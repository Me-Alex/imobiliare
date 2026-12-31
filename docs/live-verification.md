# Live verification pack (Phase 78, preparation)

Status: **tooling ready, NOT run against production — no live pass is
claimed.** The live site still serves the pre-redesign build until the
deploy path is fixed (`deploy-runbook.md`); running this against it
today would verify the old build, which is exactly the confusion this
pack exists to prevent after the first real deploy.

## The smoke script

```sh
bun run smoke:live https://<deployed-origin>     # --json for machine output
bun run smoke:live http://localhost:3000         # local dev/preview server
```

Read-only GETs, 20s timeout each, exit 1 on any failure, every
failure prints the observed status/detail and the rest still run:

- Public routes 200 + HQS branding: `/`, `/proprietati`, `/zone`,
  `/agenti`, `/ghiduri`, `/calculator-ipotecar`, `/evaluare`,
  `/contact`, `/en` (a 200 without branding = wrong build served).
- `/termeni`, `/confidentialitate`, `/login` 200 **and** `noindex`
  (drafts/auth must not become indexable by accident).
- `GET /api/health` 200 with `status: "ok"`; on 503 the missing
  required variable **names** are listed (never values).
- `GET /opengraph-image` 200, `image/png`, real PNG bytes (share
  cards, Phase 8 — smoke on first deploy).
- `/sitemap.xml` has `<urlset>` + `/proprietati` and does **not**
  list `/termeni`, `/confidentialitate`, `/login`, `/admin`.
- `/robots.txt` has a `Sitemap:` line and disallows `/api/`.
- Anonymous `GET /api/admin/dashboard` is 401.
- Legacy `/?page=calculator` 3xx-redirects to `/calculator-ipotecar`.

Logic lives in `src/lib/live-smoke.ts` (pure, injected fetch);
`src/lib/live-smoke.test.ts` covers it with a mock fetch — **unit
tests are not a live pass** and never touch the network. The e2e
public smoke (`e2e/public-smoke.spec.ts`, carried `ci.yml` job) is
the browser-level complement in CI, not a substitute for running
this against the deployed origin.

## What a pass does and does not prove

Proves: that origin, at run time, serves the new build's public
surfaces with the expected health/SEO/auth-boundary shape.

Does not prove: auth round-trips (`auth-runbook.md` §4 +
`bun run check:auth`), email/scheduler (`email-scheduler-runbook.md`
§7), migrations applied (`migrations-apply.md` per-file smoke),
real listings present, or data correctness. Each has its own
verification; do not collapse them into "smoke passed, we're live".

## First-deploy sequence

1. Deploy via the one chosen path (`deploy-runbook.md`).
2. `bun run smoke:live https://<origin>` — fix failures before
   announcing anything; a health 503 names the missing variables.
3. Auth live verification + `bun run check:auth`.
4. Migrations in queue order with their per-file smoke checks
   (order vs deploy does not matter; code tolerates absence).
5. Email/scheduler verification once provider + scheduler exist.
6. Report each result separately: deployed ≠ migrated ≠ auth-verified
   ≠ email-verified.
