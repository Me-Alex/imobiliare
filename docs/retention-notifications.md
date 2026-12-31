# Retention: quiet hours, cadence, unsubscribe (Phase 96)

Status: done locally. Migration `20261231060000_quiet_hours.sql` is
#33 in the manual queue — prepared, NOT applied.

## Sender inventory (verified in code)

Preference-governed senders (category × in-app/email matrix,
Phase 37, plus quiet hours from this phase):

| Sender | Kinds | Opt-out read | Quiet-hours read |
| --- | --- | --- | --- |
| `src/lib/alert-runner.ts` (price alerts) | price_drop, new_listing, new_match | RPC `notification_opted_out` | RPC `notification_quiet_hours` |
| `src/lib/alert-runner.ts` (saved searches) | saved_search_new, saved_search_price_drop | service-role profile read | service-role profile read (works pre-migration) |
| `src/app/api/viewings/notify/route.ts` | viewing_request | RPC | RPC |
| `src/app/api/deals/messages/notify/route.ts` | deal_message | RPC | RPC |
| `src/app/api/deals/offers/notify/route.ts` | deal_offer | RPC | RPC |

Exempt by design, stated in UI copy:

- Weekly digest (`/api/notifications/digest`): explicitly
  user-requested send, at most once a week, own `weeklyDigest`
  toggle. Quiet hours do not block a send the user just asked for.
- Transactional staff-triggered emails (lead assignment, team lead
  notice, offer status, appointment confirmation/reminder/cancel/
  update via `src/lib/notifications.ts` helpers): no preference
  category exists for them, so no toggle or quiet-hours check is
  claimed. They do carry the manage-preferences footer.
- Newsletter: subscribe-only endpoint + admin removal. There is no
  newsletter sender, so there is nothing to unsubscribe from; no
  unauthenticated unsubscribe mutation exists (anyone could remove
  anyone). If a newsletter sender is ever built, it needs a signed
  unsubscribe token first — do not ship sends before that.

## Quiet hours semantics

- Opt-in toggle `quietHours` in `profiles.notification_preferences`
  (Profil → notificări), default off.
- Fixed window 22:00–08:00 Europe/Bucharest. No per-user window is
  offered, so none is promised.
- In-app row is still created; only the email is suppressed and
  recorded `SKIPPED_QUIET_HOURS`. There is no deferral queue: the
  email is skipped, not delayed, and copy says exactly that.
- Decision priority (shared `emailSuppressionDecision` in
  `src/lib/quiet-hours.ts`): opt-out → quiet hours → provider
  not-configured → send.
- Pre-migration grace: missing RPC = quiet hours off for RPC
  senders (previous behaviour). Saved-search sender honours the
  toggle immediately via the service-role read.

## Cadence honesty

No daily/weekly delivery is promised: saved-search alert modes are
`runner` (external scheduler, no guaranteed cadence) and
`visit-only`; the digest is generated on visit and emailed only on
request, at most once a week. Guard-tested in
`src/lib/quiet-hours.test.ts` and `saved-searches.test.ts`.

## Unsubscribe

Every email sent through `notify()` now carries a footer linking to
`/cont/profil` (notification matrix + quiet hours), or a textual
pointer when no site URL is configured — never an invented link.
Opt-outs set there are honoured by the senders above; that is the
unsubscribe mechanism, and it requires sign-in (no unauthenticated
mutation).
