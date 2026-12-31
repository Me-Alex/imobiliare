# Agent activation (Phase 80, preparation)

Status: **report surface ready — no agents invented, nobody opted in
by this phase.** Activation is real accounts + real declarations;
the admin panel now shows exactly who has done what.

## What exists (inventoried)

- Public profiles (Phase 10, migration queue #10): opt-in only,
  default off for every account, active AGENT/ADMIN only, slug
  required, email/phone never public. `/agenti` shows an honest
  not-activated state pre-migration.
- Availability (Phases 7/35, queue #8 + #16): agent-declared weekly
  windows/exceptions generate viewing slots; no windows = no slots,
  honest request-a-time fallback. Nothing invents staff or hours.
- Lead SLA (queue #5): configurable first-response target, recorded
  per lead. Lead routing (Phase 63, queue #28) chooses from declared
  `agent_service_areas`; leaderboard (Phase 56, queue #27) is opt-in
  with in-database sample floors.

## New: activation report (Admin → setări, "Activare agenți")

`src/lib/agent-activation.ts` (pure) + dashboard payload
`agentActivation` + `AgentActivationPanel`. Per real AGENT/ADMIN row:

- account active; public-profile opt-in + slug (or "decizia
  agentului" when off); bio/company/license completeness;
  declared availability windows count; declared service areas;
  assigned listings / open leads from the dashboard's bounded
  windows (labelled as such).
- Verdict: activated / partial / not-started / inactive.
- Platform gates stated once: public-profile schema (#10),
  availability schema (#8), lead-SLA schema (#5) + configured target.
- **Pre-migration grace:** unapplied schema = `unknown` per item,
  never counted as done or missing, and the dashboard still loads.
- **Honest empty state:** no AGENT/ADMIN rows → the panel says
  agents appear after real accounts get the role; it invents none.

Read-only: the panel changes nothing. Opt-in, availability, and
service areas stay each agent's own declarations in their account.

## Operator/agent sequence

1. Apply migrations #5 (SLA), #8/#16 (availability), #10/#11
   (public profiles/reviews), #27–28 (leaderboard/routing) in queue
   order (`migrations-apply.md`).
2. Create real agent accounts, assign AGENT role, confirm each can
   sign in (auth runbook verification first).
3. Each agent: completes bio/company/license, decides public-profile
   opt-in + slug, declares availability windows, declares service
   areas. Nobody is opted in on their behalf.
4. Admin checks "Activare agenți": activated = all items done;
   chase partial/not-started by the exact missing item listed.
5. Verify publicly: `/agenti` lists only opted-in agents,
   `/agenti/[slug]` renders, a viewing request offers only slots
   from declared windows, a test lead routes per declared areas
   with its audit reason and SLA due time.
