-- Phase 63: configurable lead routing rules + decision audit.
--
-- Queue position: 28th migration to apply manually, after
-- 20261230130000_agent_leaderboard.sql. It depends on platform_settings
-- (20261228160000_lead_sla.sql, earlier in the queue) and on the
-- Phase 5 slice 6 lead triggers (app.lead_auto_assign flag), so apply
-- strictly in timestamp order. Never applied by the app itself.
--
-- What existed: private.pick_agent_for_lead hardcoded the ordering
-- (exact zone, primary area, stored availability/conversion scores,
-- load ratio, agent id) over agent_service_areas with a capacity cap;
-- an AFTER INSERT trigger auto-assigned unassigned leads and the admin
-- RPC reassign_leads_automatically re-ran the same pick for every
-- non-terminal lead. Nothing was configurable and no decision was
-- recorded: lead_history only noted an actual agent change, so an
-- unassigned lead carried no reason anywhere.
--
-- This migration:
--   1. Seeds platform_settings 'lead_routing_rules' with the historical
--      behaviour as one catch-all rule, so applying the migration alone
--      changes no assignment. Admins edit it via the dashboard
--      (SET_LEAD_ROUTING, admin-only, audited in admin_audit_log).
--   2. public.lead_routing_decisions: append-only audit of EVERY
--      routing evaluation (insert trigger + admin reassign), with the
--      rule, strategy, candidate/eligible counts and an explicit
--      outcome/reason. "assigned" is written only when the UPDATE
--      actually set that agent; disabled routing, no matching rule,
--      no eligible agent and all-at-capacity are recorded as
--      unassigned/kept_existing with their reason. A preset agent on
--      insert is recorded as skipped_preset, not as a routing success.
--   3. private.evaluate_lead_routing mirrors src/lib/lead-routing.ts:
--      first enabled rule matching zone/source/score band wins;
--      strategies zone_first (historical), least_loaded,
--      availability_first (stored scores, labelled as stored);
--      optional exact-zone requirement and capacity respect.
--      A malformed stored config fails safe: no assignment, reason
--      invalid_config, never a guessed fallback.
--   4. auto_assign_new_lead / reassign_leads_automatically_internal now
--      route through private.route_lead, which performs the update
--      under the app.lead_auto_assign flag exactly as Phase 5 slice 6
--      established: automatic assignment still does NOT stamp
--      first_response_at. Reassign keeps an existing agent when no
--      winner is eligible (kept_existing) instead of unassigning.
--   5. pick_agent_for_lead is kept for compatibility as a read-only
--      evaluation (no update, no audit); the routing paths no longer
--      use it.
--
-- Grace: before this migration the app behaves exactly as today (the
-- old trigger/RPC keep running); the admin panel probes
-- lead_routing_decisions, shows "rules not active" and refuses to save
-- a config that would not be applied. Idempotent: safe to re-run.

begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Config seed (historical behaviour) + shape guard
-- ---------------------------------------------------------------------------

insert into public.platform_settings (key, value)
values (
  'lead_routing_rules',
  '{
    "version": 1,
    "enabled": true,
    "rules": [
      {
        "id": "implicit",
        "name": "Regula implicită (comportamentul istoric)",
        "enabled": true,
        "zone": null,
        "source": null,
        "minScore": null,
        "maxScore": null,
        "strategy": "zone_first",
        "requireZoneMatch": false,
        "respectCapacity": true
      }
    ]
  }'::jsonb
)
on conflict (key) do nothing;

alter table public.platform_settings
  drop constraint if exists platform_settings_lead_routing_check;
alter table public.platform_settings
  add constraint platform_settings_lead_routing_check check (
    key <> 'lead_routing_rules' or jsonb_typeof(value) = 'object'
  );

-- ---------------------------------------------------------------------------
-- 2. Decision audit table (append-only for API roles)
-- ---------------------------------------------------------------------------

create table if not exists public.lead_routing_decisions (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  trigger_source text not null check (trigger_source in ('insert', 'admin_reassign')),
  outcome text not null check (
    outcome in ('assigned', 'unchanged', 'unassigned', 'kept_existing', 'skipped_preset')
  ),
  reason text not null check (char_length(reason) between 1 and 60),
  rule_id text,
  rule_name text,
  strategy text check (
    strategy is null
    or strategy in ('zone_first', 'least_loaded', 'availability_first')
  ),
  agent_id uuid references public.profiles(id) on delete set null,
  previous_agent_id uuid references public.profiles(id) on delete set null,
  candidate_count integer check (candidate_count is null or candidate_count >= 0),
  eligible_count integer check (eligible_count is null or eligible_count >= 0),
  created_at timestamptz not null default now()
);

create index if not exists lead_routing_decisions_lead_created_idx
  on public.lead_routing_decisions (lead_id, created_at desc);
create index if not exists lead_routing_decisions_created_idx
  on public.lead_routing_decisions (created_at desc);

alter table public.lead_routing_decisions enable row level security;

revoke all on table public.lead_routing_decisions from anon, authenticated;
-- Read-only for API roles; rows are written solely by the security
-- definer routing functions below.
grant select on table public.lead_routing_decisions to authenticated;

drop policy if exists lead_routing_decisions_admin_read on public.lead_routing_decisions;
create policy lead_routing_decisions_admin_read
  on public.lead_routing_decisions for select
  to authenticated
  using (public.is_admin_user());

drop policy if exists lead_routing_decisions_agent_read on public.lead_routing_decisions;
create policy lead_routing_decisions_agent_read
  on public.lead_routing_decisions for select
  to authenticated
  using (
    agent_id = (select auth.uid())
    or previous_agent_id = (select auth.uid())
  );

comment on table public.lead_routing_decisions is
  'Phase 63 append-only audit of automatic lead routing evaluations. outcome=assigned only when the update actually set agent_id; unassigned/kept_existing carry the explicit reason (routing_disabled, no_rule_matched, no_eligible_agent, all_at_capacity, zone_match_required, zone_unknown, invalid_config).';

-- ---------------------------------------------------------------------------
-- 3. Evaluation (pure mirror of src/lib/lead-routing.ts)
-- ---------------------------------------------------------------------------

create or replace function private.evaluate_lead_routing(p_lead_id uuid)
returns table (
  agent_id uuid,
  reason text,
  rule_id text,
  rule_name text,
  strategy text,
  candidate_count integer,
  eligible_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_config jsonb;
  v_desired_zone text;
  v_source text;
  v_score numeric;
  v_rule jsonb;
  v_matched jsonb;
  v_strategy text;
  v_require_zone boolean;
  v_respect_capacity boolean;
  v_fallback_exists boolean;
begin
  select lower(nullif(trim(coalesce(lead.zone_interest, property.zone, property.city, '')), '')),
         lower(nullif(trim(coalesce(lead.source, '')), '')),
         case
           when lead.score::text ~ '^-?[0-9]+(\.[0-9]+)?$' then lead.score::text::numeric
           else 0
         end
    into v_desired_zone, v_source, v_score
  from public.leads lead
  left join public.properties property on property.id = lead.property_id
  where lead.id = p_lead_id;

  if not found then
    return query select null::uuid, 'no_eligible_agent', null::text, null::text,
                        null::text, 0, 0;
    return;
  end if;

  select value into v_config
  from public.platform_settings
  where key = 'lead_routing_rules';

  -- No row (deleted after seeding): historical default, as documented.
  if v_config is null then
    v_config := '{
      "version": 1, "enabled": true,
      "rules": [{"id": "implicit", "name": "Regula implicită (comportamentul istoric)",
                 "enabled": true, "zone": null, "source": null,
                 "minScore": null, "maxScore": null, "strategy": "zone_first",
                 "requireZoneMatch": false, "respectCapacity": true}]
    }'::jsonb;
  end if;

  -- Fail safe on a malformed stored config: no assignment, explicit
  -- reason. The admin write path validates strictly; this guards
  -- direct SQL edits.
  if jsonb_typeof(v_config) <> 'object'
     or v_config -> 'version' is distinct from '1'::jsonb
     or jsonb_typeof(v_config -> 'enabled') <> 'boolean'
     or jsonb_typeof(v_config -> 'rules') <> 'array'
     or jsonb_array_length(v_config -> 'rules') > 20
     or exists (
       select 1
       from jsonb_array_elements(v_config -> 'rules') as r
       where jsonb_typeof(r) <> 'object'
          or coalesce(r ->> 'id', '') !~ '^[a-z0-9][a-z0-9-]{0,39}$'
          or coalesce(r ->> 'strategy', '') not in ('zone_first', 'least_loaded', 'availability_first')
          or jsonb_typeof(r -> 'enabled') <> 'boolean'
          or jsonb_typeof(r -> 'requireZoneMatch') <> 'boolean'
          or jsonb_typeof(r -> 'respectCapacity') <> 'boolean'
     ) then
    return query select null::uuid, 'invalid_config', null::text, null::text,
                        null::text, 0, 0;
    return;
  end if;

  if not (v_config ->> 'enabled')::boolean then
    return query select null::uuid, 'routing_disabled', null::text, null::text,
                        null::text, 0, 0;
    return;
  end if;

  -- First enabled rule whose conditions match (array order = priority).
  for v_rule in select value from jsonb_array_elements(v_config -> 'rules')
  loop
    if not (v_rule ->> 'enabled')::boolean then
      continue;
    end if;
    if v_rule -> 'zone' is not null and jsonb_typeof(v_rule -> 'zone') <> 'null'
       and lower(trim(v_rule ->> 'zone')) is distinct from v_desired_zone then
      continue;
    end if;
    if v_rule -> 'source' is not null and jsonb_typeof(v_rule -> 'source') <> 'null'
       and lower(trim(v_rule ->> 'source')) is distinct from v_source then
      continue;
    end if;
    if jsonb_typeof(v_rule -> 'minScore') = 'number'
       and v_score < (v_rule ->> 'minScore')::numeric then
      continue;
    end if;
    if jsonb_typeof(v_rule -> 'maxScore') = 'number'
       and v_score > (v_rule ->> 'maxScore')::numeric then
      continue;
    end if;
    v_matched := v_rule;
    exit;
  end loop;

  if v_matched is null then
    return query select null::uuid, 'no_rule_matched', null::text, null::text,
                        null::text, 0, 0;
    return;
  end if;

  v_strategy := v_matched ->> 'strategy';
  v_require_zone := (v_matched ->> 'requireZoneMatch')::boolean;
  v_respect_capacity := (v_matched ->> 'respectCapacity')::boolean;

  if v_require_zone and v_desired_zone is null then
    return query select null::uuid, 'zone_unknown',
                        v_matched ->> 'id', v_matched ->> 'name', v_strategy, 0, 0;
    return;
  end if;

  with candidates as (
    select profile.id as agent_id,
           area.zone,
           area.is_primary,
           area.availability_score,
           area.conversion_score,
           area.max_active_leads,
           count(active_lead.id) filter (
             where active_lead.status not in ('WON', 'CLOSED', 'LOST')
           ) as active_count,
           case when lower(area.zone) = v_desired_zone then 0 else 1 end as zone_rank
    from public.agent_service_areas area
    join public.profiles profile
      on profile.id = area.agent_id
     and profile.role = 'AGENT'
     and coalesce(profile.is_active, true)
    left join public.leads active_lead on active_lead.agent_id = profile.id
    where area.active
      and (
        case
          when v_require_zone then lower(area.zone) = v_desired_zone
          else v_desired_zone is null
               or lower(area.zone) = v_desired_zone
               or lower(area.zone) = 'toate'
        end
      )
    group by profile.id, area.zone, area.is_primary, area.availability_score,
             area.conversion_score, area.max_active_leads
  ), eligible as (
    select *
    from candidates
    where not v_respect_capacity or active_count < max_active_leads
  ), winner as (
    select agent_id
    from eligible
    order by
      -- Strategy orderings encoded positionally; final tie-break is
      -- always the agent id, so decisions are deterministic.
      case v_strategy
        when 'zone_first' then zone_rank::numeric
        when 'least_loaded' then active_count::numeric / max_active_leads
        else -availability_score
      end,
      case v_strategy
        when 'zone_first' then (not is_primary)::integer::numeric
        when 'least_loaded' then active_count::numeric
        else -conversion_score
      end,
      case v_strategy
        when 'zone_first' then -availability_score
        else zone_rank::numeric
      end,
      case v_strategy
        when 'zone_first' then -conversion_score
        when 'least_loaded' then (not is_primary)::integer::numeric
        else active_count::numeric / max_active_leads
      end,
      case v_strategy
        when 'zone_first' then active_count::numeric / max_active_leads
        when 'least_loaded' then -availability_score
        else active_count::numeric
      end,
      case v_strategy
        when 'zone_first' then active_count::numeric
        else 0::numeric
      end,
      agent_id
    limit 1
  )
  select (select agent_id from winner),
         (select count(distinct agent_id)::integer from candidates),
         (select count(distinct agent_id)::integer from eligible)
    into agent_id, candidate_count, eligible_count;

  rule_id := v_matched ->> 'id';
  rule_name := v_matched ->> 'name';
  strategy := v_strategy;

  if agent_id is not null then
    reason := 'assigned';
  elsif candidate_count = 0 then
    select exists (
      select 1
      from public.agent_service_areas area
      join public.profiles profile
        on profile.id = area.agent_id
       and profile.role = 'AGENT'
       and coalesce(profile.is_active, true)
      where area.active and lower(area.zone) = 'toate'
    ) into v_fallback_exists;
    reason := case
      when v_require_zone and v_fallback_exists then 'zone_match_required'
      else 'no_eligible_agent'
    end;
  else
    reason := 'all_at_capacity';
  end if;

  return next;
end;
$$;

revoke all on function private.evaluate_lead_routing(uuid) from public, anon, authenticated;

-- Compatibility: read-only pick, no update and no audit row. The
-- routing paths below do not use it; kept so any external caller of
-- the historical helper keeps working with the configured rules.
create or replace function private.pick_agent_for_lead(p_lead_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select agent_id from private.evaluate_lead_routing(p_lead_id);
$$;

revoke all on function private.pick_agent_for_lead(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Routing with update + audit (the only assignment path)
-- ---------------------------------------------------------------------------

create or replace function private.route_lead(
  p_lead_id uuid,
  p_trigger_source text,
  p_only_if_unassigned boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous_agent uuid;
  v_eval record;
  v_outcome text;
  v_reason text;
  v_agent uuid;
  v_changed boolean := false;
begin
  select agent_id into v_previous_agent
  from public.leads
  where id = p_lead_id
  for update;

  if not found then
    return false;
  end if;

  if p_only_if_unassigned and v_previous_agent is not null then
    insert into public.lead_routing_decisions (
      lead_id, trigger_source, outcome, reason, agent_id, previous_agent_id
    ) values (
      p_lead_id, p_trigger_source, 'skipped_preset', 'preset_agent',
      v_previous_agent, v_previous_agent
    );
    return false;
  end if;

  select * into v_eval from private.evaluate_lead_routing(p_lead_id);
  v_reason := v_eval.reason;
  v_agent := v_previous_agent;

  if v_eval.agent_id is not null and v_eval.agent_id is distinct from v_previous_agent then
    -- Automatic assignment must not stamp first_response_at (Phase 5
    -- slice 6): the update runs under the transaction-local flag the
    -- track_lead_response trigger checks.
    perform set_config('app.lead_auto_assign', 'on', true);
    update public.leads
    set agent_id = v_eval.agent_id,
        updated_at = now()
    where id = p_lead_id;
    v_changed := found;
    perform set_config('app.lead_auto_assign', 'off', true);

    if v_changed then
      v_outcome := 'assigned';
      v_reason := 'assigned';
      v_agent := v_eval.agent_id;
    else
      -- The update did not happen; never claim it did.
      v_outcome := case when v_previous_agent is null then 'unassigned' else 'kept_existing' end;
      v_reason := 'assignment_conflict';
    end if;
  elsif v_eval.agent_id is not null then
    v_outcome := 'unchanged';
    v_reason := 'already_assigned';
    v_agent := v_eval.agent_id;
  else
    v_outcome := case when v_previous_agent is null then 'unassigned' else 'kept_existing' end;
    v_reason := v_eval.reason;
  end if;

  insert into public.lead_routing_decisions (
    lead_id, trigger_source, outcome, reason, rule_id, rule_name,
    strategy, agent_id, previous_agent_id, candidate_count, eligible_count
  ) values (
    p_lead_id, p_trigger_source, v_outcome, v_reason,
    v_eval.rule_id, v_eval.rule_name, v_eval.strategy,
    v_agent, v_previous_agent, v_eval.candidate_count, v_eval.eligible_count
  );

  return v_changed;
end;
$$;

revoke all on function private.route_lead(uuid, text, boolean) from public, anon, authenticated;

create or replace function private.auto_assign_new_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.route_lead(new.id, 'insert', true);
  return new;
end;
$$;

revoke all on function private.auto_assign_new_lead() from public, anon, authenticated;

drop trigger if exists auto_assign_new_lead on public.leads;
create trigger auto_assign_new_lead after insert on public.leads
for each row execute function private.auto_assign_new_lead();

create or replace function private.reassign_leads_automatically_internal(p_lead_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  lead_row record;
  changed_count integer := 0;
begin
  if not public.is_admin_user() then
    raise exception 'Only an active administrator can reassign leads';
  end if;

  -- Every evaluated lead gets a decision row (assigned, unchanged,
  -- unassigned or kept_existing with reason); the return value counts
  -- only leads whose agent actually changed.
  for lead_row in
    select id
    from public.leads
    where (p_lead_id is null or id = p_lead_id)
      and status not in ('WON', 'CLOSED', 'LOST')
    order by created_at
  loop
    if private.route_lead(lead_row.id, 'admin_reassign', false) then
      changed_count := changed_count + 1;
    end if;
  end loop;

  return changed_count;
end;
$$;

revoke all on function private.reassign_leads_automatically_internal(uuid) from public, anon, authenticated;

commit;
