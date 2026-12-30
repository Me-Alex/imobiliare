# Agent CRM depth (Phase 26)

## Inventory (before this phase)

- Canonical store is Supabase. `leads` statuses: `NEW | CONTACTED |
  QUALIFIED | VIEWING | OFFER | CONTRACT | WON | CLOSED | LOST`
  (check constraint), RLS admin-all / agent-own for read and update.
  `crm_follow_ups`: `OPEN | DONE | CANCELLED`, update RLS admin or
  assignee, lead link immutable for non-admins (Phase 6). `deal_rooms`
  stages `NEW..CLOSED_WON/CLOSED_LOST` move only through the guarded
  `update_deal_next_step` RPC (agent/admin, CONTRACT needs an accepted
  offer, closing needs complete documents/signatures).
- The CRM page (`/cont/clienti`, AGENT/ADMIN) was a list: SLA queue,
  one-step "advance" button (`updateLeadStage`, direct update), create
  follow-up for tomorrow 10:00, complete follow-up, admin auto-assign.
  No pipeline view, no backward move, no staleness tiers beyond
  "overdue", no bulk actions, deals invisible.
- `normalizeCrmStage` folds `CONTACTED → QUALIFIED` and anything
  unknown (incl. terminal) into a display stage — fine for a badge,
  wrong for counting. The legacy Prisma `Lead`/`Offer` behind
  staff-only `/api/leads` is a separate store (consolidation debt,
  `docs/data-model.md`) and is untouched. No migration was needed.

## Pipeline board

New "Pipeline" tab (`src/lib/crm-pipeline.ts`, `src/components/crm-pipeline.tsx`):
five real stages with true lead/deal counts (n= active leads in the
header; terminal WON/CLOSED/LOST, unknown-status leads, closed/on-hold/
unknown deals counted separately in a summary line — unknown rows are
never bucketed as NEW). Cards capped at 20 per column with the remainder
stated. Deals load light (`fetchCrmDeals`, newest 200, truncation
labelled as a floor) and are read-only on the board: moving a deal here
would bypass/overwrite the guarded RPC's next-step fields, so cards link
to the case file. A deal-load failure degrades the board to leads-only
with an alert instead of blanking the CRM. Lead cards move one adjacent
stage either way via the existing `updateLeadStage`; CONTRACT has no
board "next" — closing stays a deliberate non-board decision, and there
is no reopen. The mine/team scope filter applies to leads, deals and
the stale queue; RLS scoping is unchanged underneath.

## Stale queue

Top of the contacts tab, thresholds stated in the UI: OPEN follow-up
past due = overdue, ≥3 days = stale, ≥7 days = critical; active lead
with no recorded contact (`last_contact_at`, else `created_at`) ≥7 days
= stale, ≥14 = critical, flagged when it has no OPEN follow-up. Worst
first, capped at 50 entries with the true total. Unparseable dates are
skipped, never aged by guesswork. Nothing is auto-sent or auto-closed.

## Bulk actions (safe by construction)

Selection checkboxes on lead rows, board cards and follow-up rows.
Every bulk action is planned first (`planBulkLeadMove` /
`planBulkFollowUpAction`), confirmed in a panel showing eligible n and
skipped counts by reason, capped at 25 per action, then executed and
reported by rows the database actually updated (RLS may filter).
Offered: bulk adjacent stage move, bulk complete follow-ups, bulk
snooze follow-ups (+1/+3/+7 days at 10:00, mirroring
`leads.next_follow_up_at`). Each is reversible from an undo bar
(stage back, reopen, restore previous due dates; the `last_contact_at`
stamp of a stage move is not rewound and the confirm panel says so).
There is deliberately no bulk delete and no bulk send — no real sender
exists for leads, and deletion stays admin-only at the database.

## Verification

`src/lib/crm-pipeline.test.ts` (11 tests): classification, board
counts, adjacent-only moves, stale tiers/bounds, bulk planning
(skips, dedupe, cap), snooze spans. No schema change, no new routes.
