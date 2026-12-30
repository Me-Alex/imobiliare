-- Phase 25: structured offer terms + enforced expiry.
--
-- Inventory: the case file already had a real negotiation chain
-- (property_offers with parent_offer_id / offer_kind / expires_at,
-- transitions only via transition_deal_offer, participant RLS,
-- deal_events trigger). But expires_at was never set by the app nor
-- enforced by the RPC, and terms were one free-text note. This adds
-- the structured terms columns, a structural-integrity trigger, the
-- expiry guard in the RPC, and tightens direct UPDATE RLS (the app
-- only inserts directly; every status change goes through the RPC,
-- so creators/agents no longer need a broad update policy that would
-- let them rewrite amounts or statuses outside the audit trail).
--
-- Acceptance honesty: ACCEPTED records the parties' agreement in the
-- dossier. Nothing here claims it replaces the contract concluded
-- separately in the form the law requires.
--
-- This is the 14th migration in the apply queue: apply after
-- 20261229080000_saved_search_alert_preference.sql, in timestamp
-- order with the rest. Idempotent: safe to re-run.
--
-- Pre-migration grace: the app selects the terms columns first and,
-- on a missing-column error, retries with the legacy shape; on insert
-- it retries without the terms columns, folds the terms into `notes`
-- as text, and warns the user they are text-only. expires_at itself
-- predates this migration, so expiry is recorded and displayed even
-- before it is applied — only the RPC guard and participant-recorded
-- expiry wait for it. No scheduler exists, so nothing auto-expires:
-- the UI labels past-deadline offers "expired, awaiting update".

begin;

alter table public.property_offers
  add column if not exists deposit_amount numeric,
  add column if not exists financing_type text,
  add column if not exists closing_target_date date,
  add column if not exists conditions text;

do $$
declare
  constraint_name text;
  constraint_sql text;
begin
  for constraint_name, constraint_sql in
    select * from (values
      ('property_offers_deposit_amount_check',
       'check (deposit_amount is null or deposit_amount >= 0)'),
      ('property_offers_financing_type_check',
       'check (financing_type is null or financing_type in (''CASH'', ''MORTGAGE'', ''MIXED'', ''UNDECIDED''))'),
      ('property_offers_conditions_length_check',
       'check (conditions is null or char_length(conditions) <= 1000)')
    ) as wanted(name, definition)
  loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.property_offers'::regclass
        and conname = constraint_name
    ) then
      execute format(
        'alter table public.property_offers add constraint %I %s',
        constraint_name, constraint_sql
      );
    end if;
  end loop;
end $$;

comment on column public.property_offers.deposit_amount is
  'Phase 25: proposed advance/deposit in the offer currency; null = unspecified (never inferred). 0 = declared no advance.';
comment on column public.property_offers.financing_type is
  'Phase 25: CASH | MORTGAGE | MIXED | UNDECIDED; null = unspecified.';
comment on column public.property_offers.closing_target_date is
  'Phase 25: proposed completion date; null = unspecified. A proposal, not a contractual deadline.';
comment on column public.property_offers.conditions is
  'Phase 25: structured conditions/contingencies, distinct from the free-text notes message.';
comment on column public.property_offers.expires_at is
  'Offer validity deadline. Past it the offer cannot be accepted (RPC guard); expiry is recorded by a participant — no scheduler auto-expires offers.';

create index if not exists property_offers_deal_status_expiry_idx
  on public.property_offers (deal_id, status, expires_at);

-- Structural integrity on insert, whoever the writer is: the parent
-- must belong to the same deal, the deadline must be in the future,
-- the deposit cannot exceed the offer, and the proposed completion
-- cannot be in the past. Actor/kind rules stay in the UI + RPC.
create or replace function private.validate_property_offer_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_offer_id is not null and not exists (
    select 1 from public.property_offers parent
    where parent.id = new.parent_offer_id
      and parent.deal_id is not distinct from new.deal_id
  ) then
    raise exception 'Oferta anterioara nu apartine acestui dosar.';
  end if;
  if new.expires_at is not null and new.expires_at <= now() then
    raise exception 'Valabilitatea ofertei trebuie sa fie in viitor.';
  end if;
  if new.deposit_amount is not null and new.offer_price is not null
     and new.deposit_amount > new.offer_price then
    raise exception 'Avansul propus nu poate depasi suma ofertei.';
  end if;
  if new.closing_target_date is not null and new.closing_target_date < current_date then
    raise exception 'Data propusa pentru finalizare nu poate fi in trecut.';
  end if;
  return new;
end;
$$;

revoke all on function private.validate_property_offer_terms() from public, anon, authenticated;

drop trigger if exists validate_property_offer_terms on public.property_offers;
create trigger validate_property_offer_terms
  before insert on public.property_offers
  for each row execute function private.validate_property_offer_terms();

-- Participant-only RLS, tightened: reads/inserts already require deal
-- access (20260718082057). Direct UPDATE was creator/agent/admin —
-- broader than the audited RPC and enough to rewrite an amount or a
-- status. The app never updates offers directly, so direct update is
-- admin-only now; participants act through transition_deal_offer.
drop policy if exists property_offers_deal_update on public.property_offers;
drop policy if exists property_offers_admin_update on public.property_offers;
create policy property_offers_admin_update on public.property_offers
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- transition_deal_offer, replaced with the expiry guard and
-- participant-recorded expiry (body otherwise identical to
-- 20260801103044_deal_offer_state_actions.sql).

create or replace function public.transition_deal_offer(
  p_offer_id uuid,
  p_next_status text,
  p_actor text default null,
  p_note text default null
)
returns public.property_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_offer public.property_offers%rowtype;
  v_room public.deal_rooms%rowtype;
  v_uid uuid := (select auth.uid());
  v_actor text;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 1000), '');
  v_next_status text := upper(trim(coalesce(p_next_status, '')));
  v_allowed boolean := false;
begin
  if v_uid is null then
    raise exception 'Autentificare necesara pentru actualizarea ofertei.';
  end if;

  if v_next_status not in ('ACCEPTED', 'REJECTED', 'WITHDRAWN', 'COUNTERED', 'EXPIRED') then
    raise exception 'Status oferta invalid: %', p_next_status;
  end if;

  select *
    into v_offer
  from public.property_offers
  where id = p_offer_id
  for update;

  if v_offer.id is null or v_offer.deal_id is null then
    raise exception 'Oferta nu este conectata la un Deal Room.';
  end if;

  select *
    into v_room
  from public.deal_rooms
  where id = v_offer.deal_id
  for update;

  if v_room.id is null or not private.can_access_deal(v_room.id) then
    raise exception 'Nu ai acces la aceasta oferta.';
  end if;

  v_actor := case
    when public.is_admin_user() then 'ADMIN'
    when v_room.agent_id = v_uid then 'AGENT'
    when v_room.owner_id = v_uid then 'OWNER'
    when v_room.primary_client_id = v_uid or v_offer.user_id = v_uid then 'CLIENT'
    else coalesce((
      select participant.participant_role
      from public.deal_participants participant
      where participant.deal_id = v_room.id
        and participant.profile_id = v_uid
      limit 1
    ), 'PARTICIPANT')
  end;

  if v_offer.status in ('ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED') then
    raise exception 'Oferta este deja finalizata (%).', v_offer.status;
  end if;

  -- Phase 25: an offer past expires_at can no longer be accepted,
  -- rejected, countered or withdrawn. There is no scheduler, so any
  -- participant side may record the expiry once the deadline passed
  -- (admins may still expire an offer early, as before).
  if v_offer.expires_at is not null and v_offer.expires_at <= now()
     and v_next_status <> 'EXPIRED' then
    raise exception 'Oferta a expirat la %. Marcheaz-o expirata sau trimite o oferta noua.', v_offer.expires_at;
  end if;

  v_allowed := case
    when v_next_status = 'WITHDRAWN' then
      v_actor = 'CLIENT'
      and v_offer.offer_kind = 'OFFER'
      and v_offer.status in ('SUBMITTED', 'COUNTERED')
      and (v_offer.created_by = v_uid or v_offer.user_id = v_uid or v_room.primary_client_id = v_uid)
    when v_next_status = 'COUNTERED' then
      v_offer.status = 'SUBMITTED'
      and (
        (v_offer.offer_kind = 'OFFER' and v_actor in ('OWNER', 'AGENT', 'ADMIN'))
        or (v_offer.offer_kind = 'COUNTER_OFFER' and v_actor in ('CLIENT', 'AGENT', 'ADMIN'))
      )
    when v_next_status in ('ACCEPTED', 'REJECTED') then
      v_offer.status = 'SUBMITTED'
      and (
        (v_offer.offer_kind = 'OFFER' and v_actor in ('OWNER', 'AGENT', 'ADMIN'))
        or (v_offer.offer_kind = 'COUNTER_OFFER' and v_actor in ('CLIENT', 'AGENT', 'ADMIN'))
      )
    when v_next_status = 'EXPIRED' then
      public.is_admin_user()
      or (
        v_offer.expires_at is not null
        and v_offer.expires_at <= now()
        and v_actor in ('CLIENT', 'OWNER', 'AGENT', 'ADMIN')
      )
    else false
  end;

  if not v_allowed then
    raise exception 'Actiunea % nu este permisa pentru rolul % si starea curenta %.',
      v_next_status, v_actor, v_offer.status;
  end if;

  update public.property_offers
  set status = v_next_status,
      updated_at = now(),
      negotiation_history = coalesce(negotiation_history, '[]'::jsonb)
        || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'actor_id', v_uid,
          'actor_role', v_actor,
          'from_status', v_offer.status,
          'to_status', v_next_status,
          'note', v_note,
          'at', now()
        )))
  where id = v_offer.id
  returning * into v_offer;

  if v_next_status = 'ACCEPTED' then
    update public.property_offers
    set status = 'REJECTED',
        updated_at = now(),
        negotiation_history = coalesce(negotiation_history, '[]'::jsonb)
          || jsonb_build_array(jsonb_build_object(
            'actor_id', v_uid,
            'actor_role', v_actor,
            'from_status', status,
            'to_status', 'REJECTED',
            'reason', 'Superseded by accepted offer',
            'at', now()
          ))
    where deal_id = v_room.id
      and id <> v_offer.id
      and status not in ('ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED');

    update public.deal_rooms
    set stage = 'CONTRACT',
        next_step = 'Oferta a fost acceptata. Agentul pregateste contractele si lista finala de documente.',
        next_step_owner_id = coalesce(v_room.agent_id, v_uid),
        updated_at = now()
    where id = v_room.id;
  elsif v_next_status = 'COUNTERED' then
    update public.deal_rooms
    set stage = 'OFFER',
        next_step = case
          when v_actor = 'CLIENT' then 'Proprietarul sau agentul trebuie sa raspunda la oferta revizuita.'
          else 'Clientul trebuie sa raspunda la contraoferta.'
        end,
        next_step_owner_id = case
          when v_actor = 'CLIENT' then coalesce(v_room.owner_id, v_room.agent_id)
          else v_room.primary_client_id
        end,
        updated_at = now()
    where id = v_room.id;
  elsif v_next_status in ('REJECTED', 'WITHDRAWN', 'EXPIRED') then
    update public.deal_rooms
    set stage = 'OFFER',
        next_step = case v_next_status
          when 'WITHDRAWN' then 'Oferta a fost retrasa. Clientul poate trimite o oferta noua.'
          when 'EXPIRED' then 'Oferta a expirat. Stabiliti daca se reia negocierea.'
          else 'Oferta a fost respinsa. Stabiliti daca se reia negocierea sau se inchide tranzactia.'
        end,
        next_step_owner_id = coalesce(v_room.agent_id, v_room.primary_client_id),
        updated_at = now()
    where id = v_room.id;
  end if;

  return v_offer;
end;
$$;

revoke all on function public.transition_deal_offer(uuid, text, text, text) from public, anon;
grant execute on function public.transition_deal_offer(uuid, text, text, text) to authenticated;

comment on function public.transition_deal_offer(uuid, text, text, text) is
  'Audited Deal Room offer transition with role-aware negotiation rules; Phase 25 adds the expires_at guard and participant-recorded expiry.';

commit;
