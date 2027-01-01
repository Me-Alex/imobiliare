-- Phase 108: document request from client — response + review flow.
-- Before: deal_document_requirements could be created by agent/admin
-- and read by deal members, but the assigned client/owner could not
-- respond (update RLS is staff-only), there was no decline/needs-info
-- state, and no review decision record.
-- Now: response/review columns, DECLINED + NEEDS_INFO statuses, and
-- two audited RPCs. Direct table update stays staff-only; the
-- assigned party acts only through respond_to_document_request,
-- which verifies assignment (or responsible-role party) and that an
-- uploaded document belongs to the responder before linking it.
-- Review is room agent or admin only. Every step writes a deal
-- event. Privacy unchanged: member-only reads, private bucket.
-- Idempotent: safe to re-run. Pre-apply grace: the app reports the
-- response flow as not yet activated and saves nothing.

alter table public.deal_document_requirements
  add column if not exists response_note text
    check (response_note is null or char_length(response_note) <= 2000),
  add column if not exists responded_at timestamptz,
  add column if not exists responded_by uuid references public.profiles(id) on delete set null,
  add column if not exists review_note text
    check (review_note is null or char_length(review_note) <= 2000),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null;

alter table public.deal_document_requirements
  drop constraint if exists deal_document_requirements_status_check;
alter table public.deal_document_requirements
  add constraint deal_document_requirements_status_check check (status in (
    'REQUIRED', 'UPLOADED', 'UNDER_REVIEW', 'NEEDS_INFO', 'DECLINED',
    'APPROVED', 'REJECTED', 'WAIVED'
  ));

create or replace function public.respond_to_document_request(
  p_requirement_id uuid,
  p_action text,
  p_note text default null,
  p_document_id uuid default null
)
returns public.deal_document_requirements
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requirement public.deal_document_requirements%rowtype;
  v_room public.deal_rooms%rowtype;
  v_uid uuid := (select auth.uid());
  v_action text := upper(trim(coalesce(p_action, '')));
  v_note text := nullif(left(trim(coalesce(p_note, '')), 2000), '');
  v_is_assignee boolean := false;
begin
  if v_uid is null then
    raise exception 'Autentificare necesară pentru răspuns.';
  end if;
  if v_action not in ('UPLOADED', 'DECLINED', 'NOTE') then
    raise exception 'Acțiune de răspuns invalidă: %', p_action;
  end if;

  select * into v_requirement
  from public.deal_document_requirements
  where id = p_requirement_id
  for update;
  if v_requirement.id is null then
    raise exception 'Cererea de document nu a fost găsită.';
  end if;

  select * into v_room from public.deal_rooms where id = v_requirement.deal_id;
  if v_room.id is null or not private.can_access_deal(v_room.id) then
    raise exception 'Nu ai acces la acest dosar.';
  end if;

  v_is_assignee := case
    when v_requirement.assigned_to is not null
      then v_requirement.assigned_to = v_uid
    when v_requirement.responsible_role = 'CLIENT'
      then v_room.primary_client_id = v_uid
    when v_requirement.responsible_role = 'OWNER'
      then v_room.owner_id = v_uid
    else false
  end;
  if not v_is_assignee then
    raise exception 'Doar persoana căreia i s-a cerut documentul poate răspunde.';
  end if;

  if v_requirement.status not in ('REQUIRED', 'NEEDS_INFO', 'REJECTED', 'DECLINED') then
    raise exception 'Cererea nu mai așteaptă un răspuns (%).', v_requirement.status;
  end if;

  if v_action = 'DECLINED' and (v_note is null or char_length(v_note) < 3) then
    raise exception 'Explică pe scurt de ce nu poți furniza documentul.';
  end if;
  if v_action = 'NOTE' and (v_note is null or char_length(v_note) < 3) then
    raise exception 'Scrie răspunsul tău.';
  end if;

  if v_action = 'UPLOADED' then
    if p_document_id is null or not exists (
      select 1 from public.client_documents document
      where document.id = p_document_id
        and document.user_id = v_uid
        and document.status in ('UPLOADED', 'READY_TO_SIGN', 'PENDING')
    ) then
      raise exception 'Documentul încărcat nu îți aparține sau nu este disponibil.';
    end if;
  end if;

  update public.deal_document_requirements
  set status = case v_action
        when 'UPLOADED' then 'UPLOADED'
        when 'DECLINED' then 'DECLINED'
        else status
      end,
      document_id = case when v_action = 'UPLOADED' then p_document_id else document_id end,
      response_note = coalesce(v_note, response_note),
      responded_at = now(),
      responded_by = v_uid,
      updated_at = now()
  where id = v_requirement.id
  returning * into v_requirement;

  insert into public.deal_events (deal_id, actor_id, event_type, summary, metadata)
  values (
    v_room.id, v_uid,
    case v_action
      when 'UPLOADED' then 'DOCUMENT_UPLOADED'
      when 'DECLINED' then 'DOCUMENT_DECLINED'
      else 'DOCUMENT_RESPONSE'
    end,
    case v_action
      when 'UPLOADED' then 'Document încărcat pentru cererea: ' || v_requirement.label
      when 'DECLINED' then 'Documentul nu poate fi furnizat: ' || v_requirement.label
      else 'Răspuns la cererea de document: ' || v_requirement.label
    end,
    jsonb_build_object('requirement_id', v_requirement.id, 'action', v_action)
  );

  return v_requirement;
end;
$$;

revoke all on function public.respond_to_document_request(uuid, text, text, uuid) from public, anon;
grant execute on function public.respond_to_document_request(uuid, text, text, uuid) to authenticated;

create or replace function public.review_document_request(
  p_requirement_id uuid,
  p_action text,
  p_note text default null
)
returns public.deal_document_requirements
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requirement public.deal_document_requirements%rowtype;
  v_room public.deal_rooms%rowtype;
  v_uid uuid := (select auth.uid());
  v_action text := upper(trim(coalesce(p_action, '')));
  v_note text := nullif(left(trim(coalesce(p_note, '')), 2000), '');
begin
  if v_uid is null then
    raise exception 'Autentificare necesară pentru verificare.';
  end if;
  if v_action not in ('APPROVED', 'REJECTED', 'NEEDS_INFO', 'WAIVED') then
    raise exception 'Decizie de verificare invalidă: %', p_action;
  end if;
  if v_action in ('REJECTED', 'NEEDS_INFO')
    and (v_note is null or char_length(v_note) < 3) then
    raise exception 'Explicația este obligatorie pentru respingere sau completări.';
  end if;

  select * into v_requirement
  from public.deal_document_requirements
  where id = p_requirement_id
  for update;
  if v_requirement.id is null then
    raise exception 'Cererea de document nu a fost găsită.';
  end if;

  select * into v_room from public.deal_rooms where id = v_requirement.deal_id;
  if v_room.id is null
    or not (public.is_admin_user() or v_room.agent_id = v_uid) then
    raise exception 'Doar agentul dosarului sau administratorul poate verifica documentul.';
  end if;

  if v_requirement.status not in ('UPLOADED', 'UNDER_REVIEW', 'DECLINED', 'REQUIRED', 'NEEDS_INFO') then
    raise exception 'Cererea este deja închisă (%).', v_requirement.status;
  end if;
  if v_action = 'APPROVED' and v_requirement.document_id is null then
    raise exception 'Nu poți aproba o cerere fără document asociat. Folosește renunțarea dacă documentul nu mai este necesar.';
  end if;

  update public.deal_document_requirements
  set status = v_action,
      review_note = coalesce(v_note, review_note),
      reviewed_at = now(),
      reviewed_by = v_uid,
      updated_at = now()
  where id = v_requirement.id
  returning * into v_requirement;

  insert into public.deal_events (deal_id, actor_id, event_type, summary, metadata)
  values (
    v_room.id, v_uid, 'DOCUMENT_REVIEWED',
    'Verificare document (' || v_action || '): ' || v_requirement.label,
    jsonb_build_object('requirement_id', v_requirement.id, 'action', v_action)
  );

  return v_requirement;
end;
$$;

revoke all on function public.review_document_request(uuid, text, text) from public, anon;
grant execute on function public.review_document_request(uuid, text, text) to authenticated;

comment on function public.respond_to_document_request(uuid, text, text, uuid) is
  'Assigned-party response to a document request (upload/decline/note), Phase 108.';
comment on function public.review_document_request(uuid, text, text) is
  'Agent/admin review of a document request response, Phase 108.';
