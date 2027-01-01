# Auth runbook (Phase 77 preparation; Phase 101 password reset)

Status: **prepared, awaiting operator — auth is not live-tested by
this phase.** The code paths exist and are unit/guard-tested; the
Supabase dashboard configuration and a real sign-in round-trip are
manual steps below. Nothing here claims otherwise.

## What exists (inventoried, unchanged)

- `src/contexts/auth-context.tsx`: email/password sign-in
  (`signInWithPassword`), sign-up (`signUp`, handles the
  needs-email-confirmation state), Google OAuth (`signInWithOAuth`,
  `skipBrowserRedirect` then explicit navigation). Unconfigured
  Supabase → honest "not available" errors, no demo login.
- All redirect flows return to the **initiating origin**:
  `<origin>/login?auth_callback=google`,
  `<origin>/login?auth_callback=email` and (Phase 101)
  `<origin>/login?auth_callback=recovery`
  (`getAuthCallbackUrl`, `src/lib/auth-return.ts`). Callback
  parameters/tokens are scrubbed from browser history after use;
  the pre-login return target is session-stored (1h TTL, internal
  pages only — never an external URL).
- `/login` is `noindex`; legacy `?page=login&auth_callback=…` links
  redirect to `/login` preserving callback parameters
  (`src/lib/route-config.ts`).
- **Password reset (Phase 101):** "Am uitat parola" on `/login`
  calls `resetPasswordForEmail` with the recovery callback above;
  the emailed link returns with a recovery session
  (`PASSWORD_RECOVERY` event) and the login page shows the
  set-new-password form (`auth.updateUser`, min. 8 chars with
  letters+digits). Honest states: a request being accepted does
  **not** prove an account exists or an email was delivered (the UI
  copy is conditional), and an expired/used link shows an explicit
  dead-link state with a fresh-request action. Delivery depends on
  the Supabase Auth mailer/sender configuration — operator-owned,
  not verified by this phase.

## Repo-side check (names only, contacts nothing)

```sh
bun run check:auth-readiness https://<production-origin> http://localhost:3000
```

Prints configuration states and the exact allow-list URLs for the
origins given (plus `NEXT_PUBLIC_SITE_URL`). Exit 1 on missing/invalid
`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` — both
must be present **at build time** (they are `NEXT_PUBLIC_*`), not only
as Worker runtime vars.

The existing **live** check stays `bun run check:auth`
(`scripts/check-auth.mjs`): Supabase auth settings reachable, email
provider enabled, Google state reported, anonymous requests to admin
APIs rejected, optional per-role demo-account login/refresh/profile/
admin-boundary checks via `AUTH_SMOKE_ACCOUNTS` +
`AUTH_SMOKE_PASSWORD` env (never printed). Run it only against a
deployed site with real env.

## Operator steps, in order

1. **Supabase → Authentication → URL Configuration:** Site URL =
   production origin. Redirect allow-list, for **every** origin the
   site is served from (production domain; the workers.dev origin
   while it is still in use; `http://localhost:3000` for dev):
   - `<origin>/login?auth_callback=google`
   - `<origin>/login?auth_callback=email`
   - `<origin>/login?auth_callback=recovery`
   A missing entry makes Supabase fall back to the Site URL and the
   callback marker is lost — sign-in may still work, return-target
   and error handling degrade. Add entries before announcing auth.
2. **Providers:** Email enabled; decide confirm-email on/off (sign-up
   already surfaces the confirmation state; with it on, the
   confirmation email uses the `auth_callback=email` URL above and
   Supabase's own mailer/sender settings — separate from the
   notification email in `email-scheduler-runbook.md`). Google
   enabled with its OAuth client; Google's authorized redirect URI
   is the Supabase callback URL shown in the dashboard, **not** the
   site `/login` URL.
3. **Build variables** on the chosen deploy path:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `NEXT_PUBLIC_SITE_URL` (canonical origin). Rebuild after changing
   any of them — `NEXT_PUBLIC_*` values are baked in at build time.
4. **Live verification (report back each result):**
   - sign up with a real inbox → confirmation link lands on
     `/login?auth_callback=email` → session + profile load;
   - Google sign-in round-trip lands on
     `/login?auth_callback=google`, return target honoured, URL
     scrubbed afterwards;
   - sign out, reload — session gone; sign in, reload — session kept;
   - save a favorite + a saved search, reload — both persist
     (also proves migration queue #3);
   - `bun run check:auth` against production env passes.
5. **Password reset live check (Phase 101)**: confirm the Supabase
   Auth mailer/sender can actually deliver (custom SMTP or the
   built-in mailer's limits — operator choice), then request a
   reset for a real inbox, follow the link, set a new password,
   sign out and sign in with it; also open the same link again and
   confirm the explicit expired-link state. Until this passes, do
   not announce self-service recovery in support copy.
