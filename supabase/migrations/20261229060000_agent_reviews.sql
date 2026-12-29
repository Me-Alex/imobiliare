-- Verified agent reviews (Phase 13). Idempotent; apply manually in
-- timestamp order (11th queued migration, after
-- 20261229050000_public_agent_profiles.sql — it depends on
-- profiles.public_profile). Code grace: until this is applied the RPCs
-- are absent and the UI shows an honest not-activated state; no review
-- surface exists and nothing is backfilled.
--
-- Model:
-- - One review per viewing (unique appointment_id), written only by
--   that viewing's client, only after a COMPLETED/DONE viewing with
--   recorded check-in and completion (attendance evidence, not merely
--   a booking). Trigger-enforced; RLS is defense in depth.
-- - The reviewed agent is the viewing's recorded agent:
--   coalesce(appointments.agent_id, appointments.completed_by).
--   staff_reference is a client preference, never attribution.
-- - The agent must have opted in to a public profile (Phase 10) and be
--   an active AGENT/ADMIN. Opting out later hides approved reviews
--   from every public read immediately.
-- - Reviews start PENDING and are publicly hidden until an admin
--   approves them (moderate_agent_review RPC). Rejection and takedown
--   (APPROVED -> REJECTED) are admin-only too.
-- - Public reads return rating, body, reviewer display name (first
--   name + last initial snapshot) and date — never email or phone.
--   The private viewing feedback (appointments.rating/feedback) is a
--   different surface and is never converted into a public review.
-- - The summary average is null below n=3 approved reviews, in SQL as
--   well as in the app; the count is always returned.

create table if not exists public.agent_reviews (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null unique
    references public.appointments(id) on delete cascade,
  reviewer_id uuid not null default (select auth.uid())
    references public.profiles(id) on delete cascade,
  agent_id uuid not null
    references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  body text check (body is null or char_length(body) between 1 and 1000),
  reviewer_display_name text not null default 'Client verificat'
    check (char_length(reviewer_display_name) between 1 and 80),
  status text not null default 'PENDING'
    check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  moderation_note text check (
    moderation_note is null or char_length(moderation_note) <= 500
  ),
  moderated_by uuid references public.profiles(id) on delete set null,
  moderated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agent_reviews_agent_status_idx
  on public.agent_reviews (agent_id, status, created_at desc);
create index if not exists agent_reviews_status_created_idx
  on public.agent_reviews (status, created_at desc);
create index if not exists agent_reviews_reviewer_idx
  on public.agent_reviews (reviewer_id);

-- Opt-in check usable inside RLS policies without exposing profiles.
create or replace function public.agent_review_agent_is_public(p_agent_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_agent_id
      and p.public_profile
      and p.role in ('AGENT', 'ADMIN')
      and coalesce(p.is_active, true)
  );
$$;

revoke all on function public.agent_review_agent_is_public(uuid) from public;
grant execute on function public.agent_review_agent_is_public(uuid)
  to anon, authenticated;

create or replace function public.guard_agent_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  is_service boolean :=
    coalesce(current_setting('role', true), '') in ('postgres', 'service_role');
  appt record;
  expected_agent uuid;
begin
  if tg_op = 'INSERT' then
    if actor is not null then
      new.reviewer_id := actor;
    end if;
    -- A new review is always pending moderation, whoever inserts it.
    new.status := 'PENDING';
    new.moderation_note := null;
    new.moderated_by := null;
    new.moderated_at := null;
    if coalesce(trim(new.reviewer_display_name), '') = '' then
      new.reviewer_display_name := 'Client verificat';
    end if;

    select a.client_id, a.agent_id, a.completed_by, a.status,
           a.checked_in_at, a.completed_at
      into appt
      from public.appointments a
     where a.id = new.appointment_id;
    if not found or appt.client_id is distinct from new.reviewer_id then
      raise exception 'Recenzia poate fi scrisă numai de clientul vizionării';
    end if;
    if appt.status not in ('COMPLETED', 'DONE')
       or appt.checked_in_at is null
       or appt.completed_at is null then
      raise exception 'Recenzia necesită o vizionare finalizată, cu prezența confirmată';
    end if;
    expected_agent := coalesce(appt.agent_id, appt.completed_by);
    if expected_agent is null then
      raise exception 'Vizionarea nu are un agent înregistrat';
    end if;
    if new.agent_id is distinct from expected_agent then
      raise exception 'Agentul recenzat trebuie să fie agentul înregistrat al vizionării';
    end if;
    if new.reviewer_id = new.agent_id then
      raise exception 'Nu îți poți recenza propria vizionare';
    end if;
    if not public.agent_review_agent_is_public(new.agent_id) then
      raise exception 'Agentul nu a activat profilul public';
    end if;
    return new;
  end if;

  -- UPDATE: the review itself is immutable; only moderation may change.
  if new.appointment_id is distinct from old.appointment_id
     or new.reviewer_id is distinct from old.reviewer_id
     or new.agent_id is distinct from old.agent_id
     or new.rating is distinct from old.rating
     or new.body is distinct from old.body
     or new.reviewer_display_name is distinct from old.reviewer_display_name
     or new.created_at is distinct from old.created_at then
    raise exception 'Conținutul recenziei este imuabil';
  end if;
  if new.status is distinct from old.status
     or new.moderation_note is distinct from old.moderation_note then
    if not is_service and not public.is_admin_user() then
      raise exception 'Numai administratorii pot modera recenzii';
    end if;
    if new.status not in ('APPROVED', 'REJECTED') then
      raise exception 'Decizia de moderare trebuie să fie APPROVED sau REJECTED';
    end if;
    new.moderated_by := actor;
    new.moderated_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.guard_agent_review() from public;

drop trigger if exists guard_agent_review on public.agent_reviews;
create trigger guard_agent_review
  before insert or update on public.agent_reviews
  for each row execute function public.guard_agent_review();

alter table public.agent_reviews enable row level security;

drop policy if exists agent_reviews_public_read on public.agent_reviews;
create policy agent_reviews_public_read
on public.agent_reviews for select
to anon, authenticated
using (
  status = 'APPROVED'
  and public.agent_review_agent_is_public(agent_id)
);

drop policy if exists agent_reviews_reviewer_read on public.agent_reviews;
create policy agent_reviews_reviewer_read
on public.agent_reviews for select
to authenticated
using (reviewer_id = (select auth.uid()));

drop policy if exists agent_reviews_admin_read on public.agent_reviews;
create policy agent_reviews_admin_read
on public.agent_reviews for select
to authenticated
using ((select public.is_admin_user()));

drop policy if exists agent_reviews_reviewer_insert on public.agent_reviews;
create policy agent_reviews_reviewer_insert
on public.agent_reviews for insert
to authenticated
with check (
  reviewer_id = (select auth.uid())
  and status = 'PENDING'
);

-- No update/delete policy: moderation goes through the admin RPC and
-- the trigger. Column grants keep reviewer/appointment ids and
-- moderation internals out of direct table reads.
revoke all on table public.agent_reviews from anon, authenticated;
grant select (id, agent_id, rating, body, reviewer_display_name, status, created_at)
  on table public.agent_reviews to anon, authenticated;
grant insert (appointment_id, agent_id, rating, body, reviewer_display_name)
  on table public.agent_reviews to authenticated;

-- Eligibility for the review form. Only the viewing's own client gets
-- a meaningful answer; anyone else hears "not_your_viewing". The agent
-- is named only when their profile is public (opted in).
create or replace function public.agent_review_eligibility(p_appointment_id uuid)
returns table (
  eligible boolean,
  reason text,
  agent_id uuid,
  agent_name text,
  existing_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  appt record;
  expected_agent uuid;
  existing text;
begin
  if actor is null then
    return query select false, 'not_your_viewing', null::uuid, null::text, null::text;
    return;
  end if;
  select a.client_id, a.agent_id, a.completed_by, a.status,
         a.checked_in_at, a.completed_at
    into appt
    from public.appointments a
   where a.id = p_appointment_id;
  if not found or appt.client_id is distinct from actor then
    return query select false, 'not_your_viewing', null::uuid, null::text, null::text;
    return;
  end if;

  select r.status into existing
    from public.agent_reviews r
   where r.appointment_id = p_appointment_id;
  expected_agent := coalesce(appt.agent_id, appt.completed_by);

  if appt.status not in ('COMPLETED', 'DONE')
     or appt.checked_in_at is null
     or appt.completed_at is null then
    return query select false, 'viewing_not_completed', expected_agent, null::text, existing;
    return;
  end if;
  if expected_agent is null then
    return query select false, 'agent_not_recorded', null::uuid, null::text, existing;
    return;
  end if;
  if expected_agent = actor then
    return query select false, 'self_review', expected_agent, null::text, existing;
    return;
  end if;
  if not public.agent_review_agent_is_public(expected_agent) then
    return query select false, 'agent_not_opted_in', expected_agent, null::text, existing;
    return;
  end if;
  if existing is not null then
    return query
      select false, 'already_reviewed', expected_agent,
             (select coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.name), ''))
                from public.profiles p where p.id = expected_agent),
             existing;
    return;
  end if;
  return query
    select true, null::text, expected_agent,
           (select coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.name), ''))
              from public.profiles p where p.id = expected_agent),
           null::text;
end;
$$;

revoke all on function public.agent_review_eligibility(uuid) from public, anon;
grant execute on function public.agent_review_eligibility(uuid) to authenticated;

-- Public list: approved + currently opted-in only, no contact fields.
create or replace function public.public_agent_reviews(p_agent_id uuid)
returns table (
  id uuid,
  rating integer,
  body text,
  reviewer_display_name text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.rating, r.body, r.reviewer_display_name, r.created_at
  from public.agent_reviews r
  where r.agent_id = p_agent_id
    and r.status = 'APPROVED'
    and public.agent_review_agent_is_public(r.agent_id)
  order by r.created_at desc
  limit 50;
$$;

revoke all on function public.public_agent_reviews(uuid) from public;
grant execute on function public.public_agent_reviews(uuid) to anon, authenticated;

-- Public summary over ALL approved reviews (the list above is capped):
-- count always, average only at n >= 3.
create or replace function public.public_agent_review_summary(p_agent_id uuid)
returns table (review_count integer, average_rating numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(*)::integer,
    case when count(*) >= 3 then round(avg(r.rating)::numeric, 1) end
  from public.agent_reviews r
  where r.agent_id = p_agent_id
    and r.status = 'APPROVED'
    and public.agent_review_agent_is_public(r.agent_id);
$$;

revoke all on function public.public_agent_review_summary(uuid) from public;
grant execute on function public.public_agent_review_summary(uuid)
  to anon, authenticated;

-- Admin moderation queue. No reviewer email/phone: moderation does not
-- need them, so they are not returned.
create or replace function public.admin_agent_review_queue(p_status text default 'PENDING')
returns table (
  id uuid,
  appointment_id uuid,
  rating integer,
  body text,
  reviewer_display_name text,
  agent_name text,
  property_title text,
  status text,
  moderation_note text,
  created_at timestamptz,
  moderated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin_user() then
    raise exception 'Numai administratorii pot vedea coada de moderare';
  end if;
  return query
    select r.id, r.appointment_id, r.rating, r.body,
           r.reviewer_display_name,
           coalesce(nullif(trim(agent.full_name), ''), nullif(trim(agent.name), '')),
           a.property_title,
           r.status, r.moderation_note, r.created_at, r.moderated_at
    from public.agent_reviews r
    join public.profiles agent on agent.id = r.agent_id
    join public.appointments a on a.id = r.appointment_id
    where r.status = upper(coalesce(nullif(trim(p_status), ''), 'PENDING'))
    order by r.created_at asc
    limit 100;
end;
$$;

revoke all on function public.admin_agent_review_queue(text) from public, anon;
grant execute on function public.admin_agent_review_queue(text) to authenticated;

create or replace function public.moderate_agent_review(
  p_review_id uuid,
  p_decision text,
  p_note text default null
)
returns table (id uuid, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_status text;
begin
  if not public.is_admin_user() then
    raise exception 'Numai administratorii pot modera recenzii';
  end if;
  next_status := case upper(coalesce(p_decision, ''))
    when 'APPROVE' then 'APPROVED'
    when 'REJECT' then 'REJECTED'
    else null
  end;
  if next_status is null then
    raise exception 'Decizia trebuie să fie APPROVE sau REJECT';
  end if;
  return query
    update public.agent_reviews r
       set status = next_status,
           moderation_note = nullif(trim(coalesce(p_note, '')), '')
     where r.id = p_review_id
       and r.status is distinct from next_status
    returning r.id, r.status;
  if not found then
    raise exception 'Recenzia nu există sau este deja în această stare';
  end if;
end;
$$;

revoke all on function public.moderate_agent_review(uuid, text, text)
  from public, anon;
grant execute on function public.moderate_agent_review(uuid, text, text)
  to authenticated;

comment on table public.agent_reviews is
  'Verified reviews: one per completed viewing, opted-in agents only, admin-moderated before public display. No email/phone exposure.';
