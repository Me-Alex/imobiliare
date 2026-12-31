# Token rotation runbook (Phase 74 — preparation; nothing rotated here)

Why: GitHub and Cloudflare tokens were pasted in chat on 2026-12-27.
They were not used or stored by Muse, but anything pasted into a chat
must be treated as exposed. **Status: rotation is a manual user
action; this document contains no tokens and Muse cannot revoke
anything in your provider accounts.**

Golden rules:

- Never paste a token/key/secret in chat, in the repo, in an issue, or
  in a screenshot. If one is pasted anywhere, rotate it again — the
  paste is the exposure, regardless of who saw it.
- Fresh credentials go only into provider secret stores (GitHub
  Actions secrets, Cloudflare Worker secrets, Supabase dashboard).
  Names are documented in [`environment.md`](environment.md); values
  never are.
- Least privilege + expiry where the provider offers it. A deploy
  token does not need account-admin scope.
- Rotate **before** creating the new deploy credential
  ([`deploy-runbook.md`](deploy-runbook.md) §1), so the fresh deploy
  path never depends on an exposed token.

## 1. GitHub token (pasted 2026-12-27)

- [ ] GitHub → Settings → Developer settings → Personal access tokens:
      identify the pasted token by its name/last-used date and
      **revoke/delete it**. (Fine-grained and classic lists are
      separate tabs; check both.)
- [ ] Check Settings → Applications / GitHub Apps for anything you do
      not recognise; the Muse GitHub App connection is the sanctioned
      route for repo work and needs no pasted token.
- [ ] Only if a workflow truly needs a PAT (the current deploy path
      does not): create a fine-grained token scoped to this one
      repository with the minimum permissions and a short expiry, and
      store it directly as an Actions secret. Do not copy it anywhere
      else on the way.
- [ ] Verify: the revoked token no longer appears in the list; repo
      Actions still run (they use `GITHUB_TOKEN`, not your PAT).

## 2. Cloudflare API token (pasted 2026-12-27)

- [ ] Cloudflare dashboard → My Profile → API Tokens: **delete** the
      pasted token. Deletion, not just disabling, is the rotation.
- [ ] Create the replacement only when you pick the deploy path:
  - GitHub Actions path: token with Workers deploy permission for
    this account only → store as GitHub secret
    `CLOUDFLARE_API_TOKEN`; account id as variable
    `CLOUDFLARE_ACCOUNT_ID` (an id, not a secret).
  - Workers Builds path: no API token needed for builds; do not
    create one "just in case".
- [ ] Verify: a deploy (or `wrangler whoami` locally with the new
      token in your own shell env) succeeds; the old token is gone
      from the list.

## 3. Supabase keys (know which is which before touching anything)

- `NEXT_PUBLIC_SUPABASE_ANON_KEY` is the **publishable** key: it ships
  in the client bundle by design and is constrained by RLS. It is in
  `wrangler.toml [vars]` intentionally. Rotating it is optional and
  disruptive (every builder/runtime copy must change together).
- `SUPABASE_SERVICE_ROLE_KEY` **bypasses RLS**. It must only ever be a
  Worker secret, set only on your explicit decision
  ([`environment.md`](environment.md)). If it was ever pasted/shared:
  Supabase dashboard → Settings → API → reset the service-role key,
  then update the Worker secret; expect saved-search matching /
  shared-document downloads to answer honest unavailable states until
  the new secret is in place.
- Database password / JWT secret: reset only on evidence of exposure;
  each reset invalidates sessions/connections, so schedule it.

## 4. Other provider secrets (rotate on exposure, same pattern)

Names only — where each lives and what breaks while it is missing is
in [`environment.md`](environment.md). For each: revoke at the
provider, create fresh, update the Worker secret, verify the feature,
confirm the old credential is dead at the provider.

- [ ] `ZAI_API_KEY` (AI chat)
- [ ] `RESEND_API_KEY` (+ `NOTIFICATION_FROM_EMAIL` is a sender
      address, not a secret; the domain verification is separate)
- [ ] `ALERT_RUN_SECRET` (self-generated: generate a new long random
      value, update Worker secret **and** the scheduler together)
- [ ] `TWILIO_AUTH_TOKEN` (with `TWILIO_ACCOUNT_SID` /
      `TWILIO_FROM_NUMBER`, which are identifiers)
- [ ] `SIGNING_API_KEY`, `SIGNING_WEBHOOK_SECRET` (only once an eIDAS
      vendor exists; `SIGNING_PROVIDER`/`SIGNING_PROVIDER_NAME` are
      configuration, not secrets)
- [ ] `AUTH_SMOKE_PASSWORD` / `AUTH_SMOKE_ACCOUNTS` (test-only, never
      on the Worker; rotate the demo-account password if shared)

## 5. After rotating

- [ ] `bun run check:go-live` — names-only; confirms no secret-shaped
      name crept into `wrangler.toml [vars]`.
- [ ] One real deploy through the single chosen path + post-deploy
      smoke ([`deploy-runbook.md`](deploy-runbook.md) §4). A rotation
      is not verified until the new credential has done its job once
      and the old one is confirmed revoked at the provider.
- [ ] Tell Muse "rotated" (no values) so the checklist/memory stop
      carrying the item.
- [ ] If you find a token in git history: revoking it is the fix;
      history rewriting is optional cosmetics and does not un-expose
      it. Rotate first, decide about history after.
