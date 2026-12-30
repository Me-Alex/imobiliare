# Agent availability depth (Phase 35)

Builds on Phase 7 slice 7 (declared weekly windows, one-off exceptions,
real slot generation, booking guard) and the Phase 24 viewing-day
planner (`.ics` conventions). All wall times are **Europe/Bucharest**,
labelled with the offset actually in force that date
(`Europe/Bucharest (EET, UTC+2)` / `(EEST, UTC+3)`,
`bucharestTimeZoneLabel` in `src/lib/viewing-availability.ts`) on the
booking picker and the staff editor.

## Recurring exceptions

`agent_availability_recurring_exceptions` (migration
`20261230020000`, 16th in the apply queue): a weekday rule — day off
or extra window — repeating every 1–4 weeks (UI offers weekly /
biweekly) between `start_date` and `end_date` (null = open-ended).
Occurrences are `anchor_date` plus multiples of the interval;
`anchor_date` must fall on the declared weekday (DB check + app
validation; invalid rules expand to nothing, never guessed).
Expansion is bounded to the booking horizon
(`expandRecurringExceptions`). **A one-off exception for the same
agent and date overrides the recurring rule that day**, in the slot
generator and in the booking guard alike. A day off (one-off or
recurring) wins over an extra window the same day.

## Buffer times

`buffer_minutes` was only slot-grid spacing. It is now also a minimum
gap around existing appointments: the slot generator drops slots that
would sit inside the buffer of a busy range on either side, and the
booking guard rejects a named booking that overlaps an active
appointment or sits inside the declared buffer of every window that
contains it (buffer 0 still forbids overlap, which the Phase 7 guard
did not check).

## Calendar feed (.ics with token)

Each agent can generate a subscribable feed link
`/api/calendar-feed/<token>` from their own availability page:

- Token: 32 random bytes, `hqs_cal_…`. **Only its SHA-256 hash is
  stored** (`agent_calendar_feed_tokens`, own-only RLS — not even
  admins manage a colleague's token, since generating means seeing
  the raw link). The raw link is shown once; it cannot be recovered,
  only regenerated. Revocation (`revoked_at`) stops future fetches.
- The route is rate-limited (120/hour/IP); unknown, malformed and
  revoked tokens all answer the same 404. The security-definer RPC
  `agent_calendar_feed(token_hash)` returns the agent's named,
  active appointments from −7 to +90 days (max 500): property title,
  recorded address when present, status. **No client name, email,
  phone or notes** — anyone with the link sees the viewing schedule,
  so it must not double as a client-data leak. Request-mode
  (unassigned) appointments are not in anyone's feed.
- Honesty: this is a **pull feed, not a sync**. The calendar app
  decides how often to re-fetch (often hourly or slower), edits in
  the calendar never flow back, and revocation cannot delete copies
  already downloaded. `last_used_at` (throttled to one write/hour)
  is shown as "last fetched", never as a sync guarantee.
- Events use `TZID=Europe/Bucharest` with the planner's shared
  `VTIMEZONE`; pending requests are `STATUS:TENTATIVE`; invalid
  intervals are excluded and counted in the lib, never repaired.

## Pre-migration grace

Until `20261230020000` is applied (after `20261230010000`, in
timestamp order with the queued 15): the old availability RPC has no
`recurring_exceptions`, so recurring rules are honestly none; the
staff editor's recurring and feed panels show a migration-pending
state and save nothing; the feed route answers 503 rather than an
empty calendar that would look like "no viewings". Buffer-around-busy
in the slot generator works immediately; the guard side arrives with
the migration.
