-- Phase 5 slice 6: lead first-response + configurable SLA + agent RLS guards.
--
-- What already existed (20260718082057): leads.first_response_at,
-- leads.response_due_at defaulting to created_at + 30 minutes, and a
-- track_lead_response trigger stamping first_response_at when status leaves
-- NEW. What was missing / forgeable:
--   * public/authenticated lead INSERT could preset first_response_at and a
--     far-future response_due_at (insert policies never constrained them);
--   * the assigned agent could UPDATE first_response_at / response_due_at /
--     created_at directly (trigger used coalesce(new, now()), preserving a
--     forged value);
--   * no explicit "I responded" action: answering without a stage change
--     recorded nothing;
--   * the 30-minute target was a hardcoded schema default, not configurable;
--   * on properties, a non-admin update could rewrite owner_id/agent_id
--     (agent could reassign ownership; owner could self-assign an agent,
--     bypassing the insert policy that forces agent_id null for owners).
--
-- This migration:
--   1. public.platform_settings (key/value jsonb): authenticated read,
--      admin-only write. Seeds lead_response_target_minutes = 30.
--   2. BEFORE INSERT on leads (non-admin, non-service): created_at = now(),
--      first_response_at = null, last_contact_at = null,
--      response_due_at = now() + configured target. The target is frozen on
--      the row at creation; changing the setting never rewrites existing
--      leads' due times.
--   3. track_lead_response replaced: non-admins cannot change
--      first_response_at / response_due_at / created_at; the stamp is set
--      only by the database on (a) status leaving NEW, (b) manual assignment
--      by an authenticated staff member, or (c) mark_lead_responded().
--      Automatic assignment (insert-time auto-assign and the admin
--      reassign-automatically RPC) does NOT count as a response: those
--      functions set the transaction-local flag app.lead_auto_assign, and
--      the trigger skips the stamp while it is on. Without that, every
--      auto-assigned lead would instantly "meet" the SLA.
--   4. public.mark_lead_responded(lead_id): explicit response action for
--      the assigned agent or an admin; idempotent (first stamp wins).
--   5. Properties assignment guard: non-admins cannot change owner_id or
--      agent_id on update, and an agent insert cannot preset owner_id.
--      Admin assignment (UPDATE_PROPERTY) is unaffected.
--
-- No backfill: leads worked before this migration keep first_response_at
-- null and the UI labels them "răspuns neînregistrat", excluded from
-- response-time statistics. Nothing is fabricated.
--
-- Idempotent: safe to re-run. The app tolerates this migration not being
-- applied yet (target falls back to 30, "Am răspuns" reports that the
-- response could not be recorded, admin setting is disabled with reason).

begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Platform settings
-- ---------------------------------------------------------------------------

create table if not exists public.platform_settings (
  key text primary key check (char_length(key) between 1 and 80),
  value jsonb not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint platform_settings_lead_sla_check check (
    key <> 'lead_response_target_minutes'
    or (
      jsonb_typeof(value) = 'number'
      and (value #>> '{}')::numeric between 5 and 1440
      and (value #>> '{}')::numeric = floor((value #>> '{}')::numeric)
    )
  )
);

insert into public.platform_settings (key, value)
values ('lead_response_target_minutes', '30'::jsonb)
on conflict (key) do nothing;

alter table public.platform_settings enable row level security;

revoke all on public.platform_settings from anon, authenticated;
-- The response target is operational, not secret: agents read it in CRM.
grant select, insert, update, delete on public.platform_settings to authenticated;

drop policy if exists platform_settings_authenticated_read on public.platform_settings;
create policy platform_settings_authenticated_read on public.platform_settings
for select to authenticated
using (true);

drop policy if exists platform_settings_admin_insert on public.platform_settings;
create policy platform_settings_admin_insert on public.platform_settings
for insert to authenticated
with check (public.is_admin_user());

drop policy if exists platform_settings_admin_update on public.platform_settings;
create policy platform_settings_admin_update on public.platform_settings
for update to authenticated
using (public.is_admin_user())
with check (public.is_admin_user());

drop policy if exists platform_settings_admin_delete on public.platform_settings;
create policy platform_settings_admin_delete on public.platform_settings
for delete to authenticated
using (public.is_admin_user());

create or replace function private.lead_response_target_minutes()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select case
        when jsonb_typeof(value) = 'number'
          and (value #>> '{}')::numeric between 5 and 1440
        then floor((value #>> '{}')::numeric)::integer
      end
      from public.platform_settings
      where key = 'lead_response_target_minutes'
    ),
    30
  );
$$;

revoke all on function private.lead_response_target_minutes() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Lead insert: SLA fields are database-owned
-- ---------------------------------------------------------------------------

create or replace function private.prepare_lead_sla_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Trusted database/service operations and admins (imports) keep control.
  if coalesce(current_setting('role', true), '') in ('postgres', 'service_role')
    or public.is_admin_user() then
    new.response_due_at := coalesce(
      new.response_due_at,
      coalesce(new.created_at, now())
        + make_interval(mins => private.lead_response_target_minutes())
    );
    return new;
  end if;

  new.created_at := now();
  new.first_response_at := null;
  new.last_contact_at := null;
  new.response_due_at := now()
    + make_interval(mins => private.lead_response_target_minutes());
  return new;
end;
$$;

revoke all on function private.prepare_lead_sla_insert() from public, anon, authenticated;

drop trigger if exists prepare_lead_sla_insert on public.leads;
create trigger prepare_lead_sla_insert before insert on public.leads
for each row execute function private.prepare_lead_sla_insert();

-- ---------------------------------------------------------------------------
-- 3. Lead update: guard SLA fields, stamp first response
-- ---------------------------------------------------------------------------

create or replace function private.track_lead_response()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_trusted boolean := coalesce(current_setting('role', true), '') in ('postgres', 'service_role');
  is_auto_assign boolean := coalesce(current_setting('app.lead_auto_assign', true), '') = 'on';
  is_mark_responded boolean := coalesce(current_setting('app.lead_mark_responded', true), '') = 'on';
  qualifying boolean := false;
begin
  if not is_trusted and not public.is_admin_user() then
    -- SLA timestamps are a record, not client-writable fields.
    new.created_at := old.created_at;
    new.response_due_at := old.response_due_at;
    if not is_mark_responded then
      new.first_response_at := old.first_response_at;
    end if;
  end if;

  qualifying :=
    (old.status = 'NEW' and new.status is distinct from old.status)
    or (
      new.agent_id is distinct from old.agent_id
      and not is_auto_assign
      and (select auth.uid()) is not null
    )
    or is_mark_responded;

  if qualifying and old.first_response_at is null then
    new.first_response_at := now();
  end if;

  if new.status is distinct from old.status
    or new.agent_id is distinct from old.agent_id
    or (qualifying and old.first_response_at is null) then
    if new.last_contact_at is not distinct from old.last_contact_at then
      new.last_contact_at := now();
    end if;
    insert into public.lead_history (lead_id, status, score, assigned_to, note, next_follow_up)
    values (
      new.id,
      new.status,
      new.score,
      new.agent_id::text,
      case
        when new.status is distinct from old.status then U&'Etap\0103 actualizat\0103 automat \00EEn CRM.'
        when is_mark_responded then U&'Prim r\0103spuns \00EEnregistrat \00EEn CRM.'
        else 'Lead repartizat unui agent.'
      end,
      new.next_follow_up_at
    );
  end if;
  return new;
end;
$$;

revoke all on function private.track_lead_response() from public, anon, authenticated;

drop trigger if exists track_lead_response on public.leads;
create trigger track_lead_response before update on public.leads
for each row execute function private.track_lead_response();

-- Automatic assignment must not stamp a first response (see header). The two
-- automatic paths set the transaction-local flag around their update.
create or replace function private.auto_assign_new_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_agent uuid;
begin
  if new.agent_id is not null then
    return new;
  end if;

  selected_agent := private.pick_agent_for_lead(new.id);
  if selected_agent is not null then
    perform set_config('app.lead_auto_assign', 'on', true);
    update public.leads
    set agent_id = selected_agent,
        updated_at = now()
    where id = new.id and agent_id is null;
    perform set_config('app.lead_auto_assign', 'off', true);
  end if;
  return new;
end;
$$;

create or replace function private.reassign_leads_automatically_internal(p_lead_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  lead_row record;
  selected_agent uuid;
  changed_count integer := 0;
begin
  if not public.is_admin_user() then
    raise exception 'Only an active administrator can reassign leads';
  end if;

  perform set_config('app.lead_auto_assign', 'on', true);
  for lead_row in
    select id
    from public.leads
    where (p_lead_id is null or id = p_lead_id)
      and status not in ('WON', 'CLOSED', 'LOST')
    order by created_at
  loop
    selected_agent := private.pick_agent_for_lead(lead_row.id);
    if selected_agent is not null then
      update public.leads
      set agent_id = selected_agent,
          updated_at = now()
      where id = lead_row.id
        and agent_id is distinct from selected_agent;
      changed_count := changed_count + case when found then 1 else 0 end;
    end if;
  end loop;
  perform set_config('app.lead_auto_assign', 'off', true);

  return changed_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Explicit "Am răspuns" action
-- ---------------------------------------------------------------------------

create or replace function public.mark_lead_responded(p_lead_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  stamped_at timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform set_config('app.lead_mark_responded', 'on', true);
  update public.leads
  set last_contact_at = now(),
      updated_at = now()
  where id = p_lead_id
    and (public.is_admin_user() or agent_id = (select auth.uid()))
  returning first_response_at into stamped_at;
  perform set_config('app.lead_mark_responded', 'off', true);

  if not found then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;
  return stamped_at;
end;
$$;

revoke all on function public.mark_lead_responded(uuid) from public, anon;
grant execute on function public.mark_lead_responded(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Properties: assignment fields are admin-owned after creation
-- ---------------------------------------------------------------------------

create or replace function private.protect_property_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('role', true), '') in ('postgres', 'service_role')
    or public.is_admin_user() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- An agent creating a listing cannot attribute it to an owner; an owner
    -- cannot preset the agent (admin assigns). Mirrors the insert policy,
    -- which only constrained one of the two directions.
    if public.current_account_role() = 'AGENT' and new.owner_id is not null then
      raise exception 'Agentul nu poate atribui proprietatea unui proprietar'
        using errcode = '42501';
    end if;
    if public.current_account_role() = 'OWNER' and new.agent_id is not null then
      raise exception 'Agentul este repartizat de administrator'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id
    or new.agent_id is distinct from old.agent_id then
    raise exception 'Proprietarul și agentul pot fi schimbați doar de administrator'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.protect_property_assignment() from public, anon, authenticated;

drop trigger if exists protect_property_assignment on public.properties;
create trigger protect_property_assignment before insert or update on public.properties
for each row execute function private.protect_property_assignment();

commit;
