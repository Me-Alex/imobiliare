# Deal milestones (Phase 46)

Configurable milestone templates on the transaction case file
(`deal_rooms`), next to the evidence-derived checklist.

## What it is

- Rows in `public.deal_milestones`: title, optional stage/responsible
  role/due date/note, status pending/done/skipped, optional template
  kind+key and optional evidence key.
- Three orientative templates (sale / rent / credit). Applying one is
  configurable: the agent/admin picks the items, an anchor date
  ("day 0") and per-item day offsets (previewed as real dates) before
  anything is inserted. Re-applying never duplicates an item
  (unique index per deal + template kind + key; existing items are
  shown as already in the dosar). Custom milestones can be added,
  edited, skipped/reopened and deleted (two-step) by the room agent
  or an admin — the same write boundary as document requirements.
  Other participants read them via `private.can_access_deal`. Closed
  deals are read-only (DB trigger), milestones stay as history.
- A due list computed when the dosar opens: open milestones overdue
  or due within 7 days.
- Reminders the user drives: a downloadable `.ics` of open milestones
  due today or later (all-day events, one-day-before alarm), and a
  copyable reminder text per due milestone.

## What it is not (honesty constraints)

- Done has exactly two labelled forms. (a) Derived at read time from
  a real dosar record via the evidence key (completed viewing,
  recorded feedback, accepted offer, complete documents/signatures,
  closed-won stage) — never stored, so if the record stops satisfying
  it the milestone stops showing done. (b) A manual confirmation,
  stored with author/time/note and labelled "confirmat manual";
  `completion_source` can only be `'manual'` in the database, and the
  trigger stamps the caller as author so confirmations cannot be
  forged for someone else. A manual done on an evidence-linked
  milestone states that the dosar record does not confirm it yet.
- Templates are general information, not legal advice and not a
  statement of what a notary or bank requires; offsets are editable
  suggestions and new rows always start pending.
- No scheduler and no sending: nothing is emailed, pushed or messaged
  by HQS (alert delivery still has no decided provider/scheduler).
  The due list exists only when the page is opened; the `.ics` is a
  static copy the user imports (past-due and undated open milestones
  are excluded and counted in the UI; whether an alarm fires is the
  calendar app's decision); the reminder text is copied and sent by
  the user and asks rather than accuses, because a milestone resolved
  off-platform looks identical to an unresolved one until confirmed.

## Data and migration

Migration `20261230080000_deal_milestones.sql` (22nd queued,
idempotent). Reads via `private.can_access_deal`; writes
admin-or-room-agent; completion-consistency constraint keeps stored
done manual-only with author/time. Pre-migration the panel shows a
not-activated state and saves nothing locally.
