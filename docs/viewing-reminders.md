# Viewing reminders (Phase 64)

## What exists

- **In-app, on open** (`src/lib/viewing-reminders.ts`,
  `src/components/viewing-reminders.tsx`): on „Vizionările mele”, above
  the Phase 24 day planner, confirmed/checked-in/pending viewings
  starting within the next 7 days, bucketed *în desfășurare / începe
  curând (≤2 h) / astăzi / mâine / zilele următoare*, with relative
  labels („în 45 min”). Computed in the browser from the already
  loaded rows when the page opens, recomputable by button; the
  computation time (Europe/Bucharest) is shown.
- **`.ics` with alarms**: the reminder panel, the Phase 24 planner
  export and the Phase 35 agent calendar feed now all write two
  `VALARM`s per event (`TRIGGER:-P1D`, `TRIGGER:-PT1H`, shared
  `viewingValarmLines`). Pending stays `STATUS:TENTATIVE` and is only
  in a download when explicitly requested.

## Honesty rules

- **No scheduler exists.** HQS sends no automatic viewing-reminder
  email/notification at a set time, and nothing happens while the
  page is closed. The panel and every `.ics` `DESCRIPTION` say so.
- The alarm is shown by the user's own calendar app **if** it accepts
  it; many apps ignore alarms in subscribed (Phase 35 feed) calendars.
  Downloaded files are static copies — re-download after a change or
  cancellation; a cancelled viewing already imported is not removed.
- Only recorded rows: pending labelled unconfirmed; cancelled,
  completed/no-show/other, past, invalid-interval and beyond-horizon
  rows are excluded **and counted** in the panel. Location only when
  an address is recorded; no contact details in any export.
- Europe/Bucharest wall times via `bucharestWallToInstant`
  (DST-correct elapsed minutes; spring-forward-gap times counted
  invalid, ambiguous fall-back times resolve to first occurrence).
- Email is untouched: `appointments-v2/notify` remains a manual,
  staff-triggered action, not a reminder schedule. Notification
  preferences (Phase 37) and the weekly digest are unchanged.

No migration, no new API route.
