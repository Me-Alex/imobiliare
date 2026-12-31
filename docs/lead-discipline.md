# Lead discipline (Phase 94)

## Inventory (what already existed)

- **Routing** (Phase 63, `docs/lead-routing.md`): configurable ordered
  rules in `platform_settings`, decision journal
  `lead_routing_decisions`, explicit unassigned reasons, capacity
  respected, stored availability/conversion scores labelled as stored.
  Migration `20261231010000_lead_routing_rules.sql` is in the manual
  queue; before it applies, the historical hardcoded assignment runs
  and the admin panel says the rules are not active.
- **First-response SLA** (Phase 5 slice 6, `src/lib/lead-sla.ts`):
  target minutes configurable (default 30, bounds 5–1440), frozen onto
  each lead as `response_due_at` at creation; `first_response_at`
  stamped by the database on stage leaving NEW, manual assignment or
  the explicit „Am răspuns” RPC — never by automatic assignment.
  30-day median/p90/within-target already shown in CRM and admin.
- **Reminders/queue**: CRM response queue ordered overdue-first with
  awaiting/overdue/oldest-waiting counts and a „Fără prim răspuns”
  filter; per-lead overdue labels; follow-up tasks
  (`crm_follow_ups`) with due dates. There is no push/email reminder
  for an unanswered lead — that still depends on the email provider +
  scheduler decision (see `email-scheduler-runbook.md`), so nothing
  here pretends a reminder was sent.

## Added: weekly first-response report

`src/lib/lead-weekly-report.ts` + shared panel
`src/components/lead-weekly-report.tsx`, shown in the CRM response
queue (scoped leads, count stated) and in the admin leads card
(bounded 200-lead window, truncation flagged when the bound is hit).

- Last 8 Monday–Sunday weeks (Europe/Bucharest), bucketed by lead
  creation; current week labelled partial.
- Per week: leads created (n=), median first response **only at
  n≥3 recorded responses** (`MIN_WEEKLY_MEDIAN_SAMPLE`), within-target
  share with its sample, unrecorded count (worked before recording —
  excluded from timing), still-awaiting and overdue-now counts.
- Honest empty state when no response is recorded in the shown weeks.
- Week-over-week median delta only when both complete weeks clear the
  floor.

## Tuning guidance (operator, not automation)

- Read the median with its n=; a week under the floor is "not enough
  data", not zero performance. Judge trends over several complete
  weeks, not the partial current week.
- If within-target share is low but the median is inside the target,
  the tail (p90 in the 30-day stats) is the problem: check the overdue
  queue ordering and capacity (`max_active_leads`) before shortening
  the target.
- Changing the SLA target affects only new leads; existing
  `response_due_at` values are frozen, so a target change shows up in
  the weekly report gradually, week by week — do not compare the first
  mixed week against pure weeks.
- Routing tuning: use the decision journal's unassigned reasons
  (`all_at_capacity`, `zone_match_required`, …) before adding rules;
  availability/conversion are stored scores, so
  `availability_first` only helps if someone maintains those scores.
- A rising unrecorded count means leads are being worked outside the
  recorded paths (stage change / manual assignment / „Am răspuns”);
  fix the habit, not the statistic.

Tests: `src/lib/lead-weekly-report.test.ts` (empty state, median
floor, unrecorded/awaiting counting, Bucharest week bucketing,
complete-week delta gating, truncation flag).
