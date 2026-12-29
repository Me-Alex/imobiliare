-- Phase 6 slice 5: RLS residuals — deal-room parties + follow-up lead link.
--
-- Static audit findings (Phase 5 slice 6) left two forgeable surfaces:
--
-- 1. public.deal_rooms: the update policy lets the assigned agent update
--    the row (with check agent_id stays theirs), but nothing stopped that
--    agent rewriting primary_client_id / owner_id / lead_id / property_id
--    on an existing deal — i.e. granting case-file access to an arbitrary
--    account (private.can_access_deal trusts those columns) or revoking
--    the real client's/owner's access. next_step_owner_id also grants
--    access and could be set to anyone by direct update, bypassing the
--    participant check inside update_deal_next_step(). On insert, an agent
--    could preset owner_id to someone other than the property's owner.
--
-- 2. public.crm_follow_ups: the update policy checks assigned_to stays
--    the caller, but lead_id (and created_by) could be rewritten,
--    re-attaching a follow-up — and its notes — to a different lead.
--
-- This migration adds guard triggers in the same style as
-- private.protect_property_assignment() (20261228160000):
--   * deal_rooms INSERT (non-admin): agent_id/created_by must be the
--     caller (already policy-enforced; restated so the invariant does not
--     depend on policy edits), owner_id is derived from the property and
--     a mismatched preset is rejected, next_step_owner_id must be null or
--     one of the deal's parties. primary_client_id may be named at
--     creation — naming the client is the agent's job, leads carry no
--     account id to derive it from, and the agent could add the same
--     person via deal_participants anyway — but it is immutable after.
--   * deal_rooms UPDATE (non-admin): property_id, primary_client_id,
--     owner_id, agent_id, lead_id, created_by are immutable;
--     next_step_owner_id must stay null or point at a party/participant
--     (mirrors update_deal_next_step, so the RPCs keep working).
--   * crm_follow_ups UPDATE (non-admin): lead_id and created_by immutable.
--
-- Admins and trusted database/service operations are unaffected.
-- Appointments team visibility is deliberately UNCHANGED here: any agent
-- reading/updating all appointments was an explicit design choice in the
-- original migration and remains a product decision for the owner.
--
-- Idempotent: safe to re-run. No app change depends on it — pre-migration
-- behaviour is exactly as before (grace), the guards only reject writes
-- the UI never makes.

begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Deal rooms: parties are admin-owned after creation
-- ---------------------------------------------------------------------------

create or replace function private.protect_deal_room_parties()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  property_owner uuid;
begin
  if coalesce(current_setting('role', true), '') in ('postgres', 'service_role')
    or public.is_admin_user() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.agent_id is distinct from (select auth.uid())
      or new.created_by is distinct from (select auth.uid()) then
      raise exception 'Dosarul poate fi creat doar de agentul responsabil'
        using errcode = '42501';
    end if;

    -- The owner is a fact about the property, not a choice on the deal.
    select property.owner_id into property_owner
    from public.properties property
    where property.id = new.property_id;
    if new.owner_id is not null and new.owner_id is distinct from property_owner then
      raise exception 'Proprietarul dosarului trebuie să fie proprietarul proprietății'
        using errcode = '42501';
    end if;
    new.owner_id := property_owner;

    if new.next_step_owner_id is not null
      and new.next_step_owner_id is distinct from new.primary_client_id
      and new.next_step_owner_id is distinct from new.owner_id
      and new.next_step_owner_id is distinct from new.agent_id then
      raise exception 'Responsabilul pasului următor trebuie să fie parte în dosar'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.property_id is distinct from old.property_id
    or new.primary_client_id is distinct from old.primary_client_id
    or new.owner_id is distinct from old.owner_id
    or new.agent_id is distinct from old.agent_id
    or new.lead_id is distinct from old.lead_id
    or new.created_by is distinct from old.created_by then
    raise exception 'Părțile dosarului pot fi schimbate doar de administrator'
      using errcode = '42501';
  end if;

  -- next_step_owner_id grants case-file access via can_access_deal, so it
  -- may only point at an existing party or participant (same rule the
  -- update_deal_next_step RPC already enforces).
  if new.next_step_owner_id is not null
    and new.next_step_owner_id is distinct from old.primary_client_id
    and new.next_step_owner_id is distinct from old.owner_id
    and new.next_step_owner_id is distinct from old.agent_id
    and not exists (
      select 1
      from public.deal_participants participant
      where participant.deal_id = old.id
        and participant.profile_id = new.next_step_owner_id
    ) then
    raise exception 'Responsabilul selectat nu este participant în dosar'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.protect_deal_room_parties() from public, anon, authenticated;

drop trigger if exists protect_deal_room_parties on public.deal_rooms;
create trigger protect_deal_room_parties before insert or update on public.deal_rooms
for each row execute function private.protect_deal_room_parties();

-- ---------------------------------------------------------------------------
-- 2. Follow-ups: the lead link is immutable for non-admins
-- ---------------------------------------------------------------------------

create or replace function private.protect_follow_up_lead()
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

  if new.lead_id is distinct from old.lead_id
    or new.created_by is distinct from old.created_by then
    raise exception 'Solicitarea asociată poate fi schimbată doar de administrator'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.protect_follow_up_lead() from public, anon, authenticated;

drop trigger if exists protect_follow_up_lead on public.crm_follow_ups;
create trigger protect_follow_up_lead before update on public.crm_follow_ups
for each row execute function private.protect_follow_up_lead();

commit;
