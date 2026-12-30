# Rent ledger (Phase 45)

Manual landlord bookkeeping on `/cont/proprietatile-mele` (OWNER/AGENT;
the ADMIN portfolio view does not get a personal ledger).

## What it is

- Manual entries in `public.rent_ledger_entries`: rent due (with
  optional period month, manually recorded received amount/date),
  expenses, deposits received/returned, other income. An entry may
  link to a managed listing (the picker prefills label and, if empty,
  the listing price as an editable starting point) or stand alone with
  a free label; the label is a snapshot, so archiving a listing never
  erases history.
- A due list computed when the page opens: unsettled rent overdue, due
  today, or due within 7 days.
- Per-currency totals (EUR and RON are never summed): recorded due,
  recorded received, recorded outstanding, expenses, other income,
  deposits held. A recorded overpayment shows as a negative
  outstanding rather than being clamped away.
- CSV export of exactly the filtered rows shown, each labelled
  `source=manual_entry` with status as of export; formula-injection
  escaping is the shared Phase 36 rule.
- Reminders the landlord drives: a downloadable `.ics` of unsettled
  rent due today or later (all-day events, one-day-before alarm), and
  a copyable reminder text per due row.

## What it is not (honesty constraints)

- No payment processing, no bank connection, no verification: "notat
  ca primit" means the landlord recorded it, never that HQS confirmed
  money moved. There is no pay/collect button and no such column.
- No scheduler and no sending: nothing is emailed, pushed or messaged
  by HQS. The `.ics` is a static copy the landlord imports; later
  edits do not update it, past-due rows are excluded (and counted in
  the UI), and whether an alarm fires is the calendar app's decision.
  The reminder text is copied and sent by the landlord; it asks rather
  than accuses, because an unrecorded payment looks identical to an
  unpaid one in a manual ledger.
- Totals are bookkeeping from manual rows, not a legal debt statement
  or a fiscal document. Tenant labels are the landlord's own text,
  never a verified identity.

## Data and migration

Migration `20261230070000_rent_ledger.sql` (21st queued, idempotent).
Own-only RLS with deliberately no admin override. Constraints keep
received bookkeeping on rent rows only. Pre-migration the panel shows
a not-activated state and saves nothing locally.
