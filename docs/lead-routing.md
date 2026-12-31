# Lead routing rules (Phase 63)

Configurable automatic assignment of Supabase `leads` to agents, with an
audit row for every routing decision and an explicit unassigned reason
when no assignment happens. Pure logic: `src/lib/lead-routing.ts`;
database mirror: `supabase/migrations/20261231010000_lead_routing_rules.sql`
(**28th in the manual migration queue**, after
`20261230130000_agent_leaderboard.sql`; depends on `platform_settings`
from the Phase 5 slice 6 SLA migration, so apply in timestamp order).

## What existed before

`private.pick_agent_for_lead` hardcoded one ordering over
`agent_service_areas` (exact zone → primary area → stored
availability/conversion scores → load ratio → agent id, capacity
`max_active_leads` respected), run by an AFTER INSERT trigger and by the
admin RPC `reassign_leads_automatically`. Nothing was configurable and
no decision was recorded: `lead_history` only noted an actual agent
change, so an unassigned lead had no recorded reason anywhere.

## Rules

Stored in `platform_settings` under `lead_routing_rules`, edited only by
an admin (dashboard PATCH `SET_LEAD_ROUTING`, itself written to
`admin_audit_log`). The migration seeds the historical behaviour as one
catch-all rule, so applying it alone changes no assignment.

- Global switch: off = no automatic assignment at all; new leads stay
  unassigned with reason `routing_disabled`.
- Ordered rules (max 20): the first **enabled** rule whose conditions
  match decides. Conditions: zone, source, score band (`null` = any).
- Per rule: strategy, `requireZoneMatch` (exact zone only; the `toate`
  fallback does not qualify), `respectCapacity`.
- Strategies: `zone_first` (the historical ordering), `least_loaded`
  (active/capacity ratio first), `availability_first`. Availability and
  conversion are **stored** scores on `agent_service_areas` (seeded
  defaults 100/50), not measurements computed by the routing code.
  Final tie-break is always the agent id, so decisions are
  deterministic.
- A malformed stored config fails safe in the database: no assignment,
  reason `invalid_config`, never a guessed fallback. The admin write
  path validates strictly and rejects invalid configs.

## Decision audit

`public.lead_routing_decisions` (append-only for API roles; admin read,
assigned/previous agent read) gets one row per evaluation: insert
trigger and admin reassign alike, with rule id/name, strategy,
candidate/eligible counts (distinct agents), previous agent and
outcome:

- `assigned` — only when the UPDATE actually set that agent;
- `unchanged` — the winner already was the agent;
- `unassigned` — still no agent, with reason (`routing_disabled`,
  `no_rule_matched`, `no_eligible_agent`, `all_at_capacity`,
  `zone_match_required`, `zone_unknown`, `invalid_config`);
- `kept_existing` — reassign found no eligible winner and the existing
  agent was kept (never silently unassigned);
- `skipped_preset` — the lead arrived with a manually preset agent;
  routing did not intervene and does not claim the assignment.

Automatic assignment still runs under the `app.lead_auto_assign` flag
from Phase 5 slice 6, so it never stamps `first_response_at` and never
counts as a first response.

## Grace before the migration

Until the migration is applied, the database keeps running the
historical hardcoded assignment and there is no decision journal. The
admin panel probes `lead_routing_decisions`, states that the rules are
not active, disables the form, and the save endpoint returns 503
without storing anything — a saved-but-unapplied config would be a
false claim. The CRM "repartizează" action reports only how many leads
actually changed agent; zero is reported as zero, with the possible
reasons, never as success.

## Admin panel bounds

The panel (Setări → Reguli de rutare) shows the last 30 decisions, the
unassigned queue and per-agent workload **from the bounded dashboard
window** (n= stated, leads limit 200), so workload can understate the
full-table load the database sees at decision time. The preview is a
simulation over that window and assigns nothing.
