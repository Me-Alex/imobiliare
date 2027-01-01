-- Phase 107: offer-to-deal conversion.
-- Before: accepting an offer inside a Deal Room flipped the stage to
-- CONTRACT, but the agreed terms stayed only on the offer row (no
-- snapshot in the dosar), parties were not ensured as participants,
-- no contract document requirement was added, and offers predating
-- Deal Rooms (deal_id null) could not be accepted at all.
-- Now acceptance, in the same audited RPC transaction:
--   * creates + links the dosar for an orphan offer (owner/agent/
--     client/admin only), seeding the standard requirements;
--   * snapshots price/currency/deposit/financing/closing/conditions
--     onto deal_rooms (accepted_offer_id unique = no duplicate
--     conversion; the RPC already rejects finalized offers, so a
--     second accept cannot re-run it);
--   * ensures client/owner/agent participant rows;
--   * adds the reservation-offer document requirement if absent;
--   * records an OFFER_ACCEPTED deal event.
-- Accepting still only records the parties' agreement in the dosar;
-- it does not replace the contract concluded separately in the form
-- the law requires. Depends on queued #14 (offer terms columns).
-- Idempotent: safe to re-run. Pre-apply grace: the app derives the
-- conversion summary from the accepted offer row and labels it as
-- derived, not snapshotted.

alter table public.deal_rooms
  add column if not exists accepted_offer_id uuid references public.property_offers(id) on delete set null,
  add column if not exists agreed_price numeric,
  add column if not exists agreed_currency text,
  add column if not exists agreed_deposit_amount numeric,
  add column if not exists agreed_financing_type text,
  add column if not exists agreed_closing_target_date date,
  add column if not exists agreed_conditions text,
  add column if not exists agreement_recorded_at timestamptz;

create unique index if not exists deal_rooms_accepted_offer_unique_idx
  on public.deal_rooms (accepted_offer_id)
  where accepted_offer_id is not null;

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
  v_property public.properties%rowtype;
  v_created_room boolean := false;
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

  if v_offer.id is null then
    raise exception 'Oferta nu a fost gasita.';
  end if;

  -- Phase 107: an accepted offer must land in a deal dosar. Offers
  -- predating Deal Rooms (deal_id null) previously could not be
  -- transitioned at all; accepting one now creates the room from
  -- the offer + property parties, links the offer, and continues
  -- through the same audited path. Only the property owner/agent,
  -- the offer client, or an admin may do this.
  if v_offer.deal_id is null then
    if v_next_status <> 'ACCEPTED' then
      raise exception 'Oferta nu este conectata la un Deal Room.';
    end if;
    select * into v_property from public.properties where id = v_offer.property_id;
    if v_property.id is null then
      raise exception 'Proprietatea ofertei nu mai exista.';
    end if;
    if not (
      public.is_admin_user()
      or v_property.owner_id = v_uid
      or v_property.agent_id = v_uid
      or v_offer.user_id = v_uid
      or v_offer.created_by = v_uid
    ) then
      raise exception 'Nu ai acces la aceasta oferta.';
    end if;
    insert into public.deal_rooms (
      property_id, primary_client_id, owner_id, agent_id, title,
      stage, next_step, next_step_owner_id, created_by
    ) values (
      v_offer.property_id, v_offer.user_id, v_property.owner_id,
      v_property.agent_id,
      'Tranzacție · ' || coalesce(v_property.title, v_offer.property_title, 'Proprietate'),
      'OFFER', 'Oferta acceptată se înregistrează în dosar.',
      coalesce(v_property.agent_id, v_uid), v_uid
    )
    returning * into v_room;
    v_created_room := true;
    update public.property_offers set deal_id = v_room.id where id = v_offer.id;
    v_offer.deal_id := v_room.id;
    perform private.seed_deal_requirements(v_room.id);
  else
    select *
      into v_room
    from public.deal_rooms
    where id = v_offer.deal_id
    for update;

    if v_room.id is null or not private.can_access_deal(v_room.id) then
      raise exception 'Nu ai acces la aceasta oferta.';
    end if;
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

    -- Phase 107 conversion: carry the agreed terms into the dosar
    -- as a snapshot (later offer edits cannot rewrite the deal),
    -- ensure the parties are participants, and add the contract
    -- document requirements if absent. accepted_offer_id is unique,
    -- and this RPC rejects already-finalized offers, so conversion
    -- cannot run twice or create a duplicate dosar.
    if v_room.accepted_offer_id is not null
      and v_room.accepted_offer_id <> v_offer.id then
      raise exception 'Dosarul are deja o ofertă acceptată înregistrată.';
    end if;

    update public.deal_rooms
    set stage = 'CONTRACT',
        accepted_offer_id = v_offer.id,
        agreed_price = v_offer.offer_price,
        agreed_currency = v_offer.currency,
        agreed_deposit_amount = v_offer.deposit_amount,
        agreed_financing_type = v_offer.financing_type,
        agreed_closing_target_date = v_offer.closing_target_date,
        agreed_conditions = v_offer.conditions,
        agreement_recorded_at = coalesce(agreement_recorded_at, now()),
        next_step = 'Oferta a fost acceptata. Agentul pregateste contractele si lista finala de documente.',
        next_step_owner_id = coalesce(v_room.agent_id, v_uid),
        next_step_due_at = coalesce(
          v_offer.closing_target_date::timestamptz, next_step_due_at
        ),
        updated_at = now()
    where id = v_room.id
    returning * into v_room;

    insert into public.deal_participants (deal_id, profile_id, participant_role, attendance_status)
    select v_room.id, party.profile_id, party.role, 'CONFIRMED'
    from (values
      (coalesce(v_room.primary_client_id, v_offer.user_id), 'CLIENT'::text),
      (v_room.owner_id, 'OWNER'::text),
      (v_room.agent_id, 'AGENT'::text)
    ) as party(profile_id, role)
    where party.profile_id is not null
    on conflict (deal_id, profile_id) do nothing;

    insert into public.deal_document_requirements
      (deal_id, document_type, label, responsible_role, assigned_to, requested_by)
    values
      (v_room.id, 'reservation_offer', 'Ofertă și rezervare', 'AGENT',
        v_room.agent_id, coalesce(v_room.agent_id, v_uid))
    on conflict (deal_id, document_type) do nothing;

    insert into public.deal_events (deal_id, actor_id, event_type, summary, metadata)
    values (
      v_room.id, v_uid, 'OFFER_ACCEPTED',
      'Ofertă acceptată înregistrată în dosar: '
        || v_offer.offer_price::text || ' ' || coalesce(v_offer.currency, 'EUR'),
      jsonb_build_object(
        'offer_id', v_offer.id,
        'created_room', v_created_room,
        'agreed_price', v_offer.offer_price,
        'agreed_currency', v_offer.currency
      )
    );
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
  'Audited Deal Room offer transition; Phase 107 acceptance converts the offer into the deal dosar (terms snapshot, parties, requirements, orphan-offer room creation).';
