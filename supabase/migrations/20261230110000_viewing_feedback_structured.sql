-- Phase 53: structured viewing feedback.
--
-- Four optional dimension ratings (1-5) and up to 6 tags from a fixed
-- vocabulary on public.appointments, next to the existing overall
-- rating / verbatim feedback / would_proceed. Captured only after a
-- completed viewing: the existing appointments_update policy plus the
-- private.enforce_appointment_flow() trigger already restrict a client
-- to feedback fields on COMPLETED/DONE rows, and the client update is
-- additionally filtered to those statuses. No RLS change: participants
-- read as before (owner of the listing, assigned agent, admin, the
-- client); the owner performance page shows dimensions/tags only as
-- aggregates from n>=3 and verbatim comments without reviewer name or
-- contact data, as before.
--
-- This is the 25th migration in the apply queue: apply after
-- 20261230100000_saved_search_organization.sql, in timestamp order with
-- the rest. Idempotent: safe to re-run.
--
-- Pre-migration grace: the client selects/saves the structured columns
-- first and, on a missing-column error, retries with the legacy column
-- list — viewings list and the decision/rating/comment keep saving
-- exactly as before, and the UI tells the client the structured part
-- is pending activation instead of claiming it was saved.

begin;

create schema if not exists private;

-- Fixed tag vocabulary mirroring src/lib/viewing-feedback.ts. CHECK
-- constraints cannot contain subqueries, so validation lives in this
-- immutable helper (private schema: not exposed as RPC).
create or replace function private.viewing_feedback_tags_valid(tags text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_length(tags, 1), 0) <= 6
    and not exists (
      select 1 from unnest(tags) as tag
      where tag not in (
        'luminos', 'linistit', 'zgomotos', 'spatios', 'inghesuit',
        'renovare-necesara', 'pret-corect', 'pret-mare', 'zona-buna',
        'parcare-dificila'
      )
    )
    and coalesce(array_length(tags, 1), 0) = (
      select count(distinct tag) from unnest(tags) as tag
    );
$$;

alter table public.appointments
  add column if not exists feedback_condition_rating smallint,
  add column if not exists feedback_light_rating smallint,
  add column if not exists feedback_layout_rating smallint,
  add column if not exists feedback_price_rating smallint,
  add column if not exists feedback_tags text[] not null default '{}';

do $$
declare
  column_name text;
begin
  foreach column_name in array array[
    'feedback_condition_rating', 'feedback_light_rating',
    'feedback_layout_rating', 'feedback_price_rating'
  ]
  loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.appointments'::regclass
        and conname = 'appointments_' || column_name || '_check'
    ) then
      execute format(
        'alter table public.appointments add constraint %I check (%I is null or %I between 1 and 5)',
        'appointments_' || column_name || '_check', column_name, column_name
      );
    end if;
  end loop;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.appointments'::regclass
      and conname = 'appointments_feedback_tags_check'
  ) then
    alter table public.appointments
      add constraint appointments_feedback_tags_check
      check (private.viewing_feedback_tags_valid(feedback_tags));
  end if;
end $$;

-- Clients may update the new feedback columns on their completed
-- viewings (policy + trigger still bound which rows/fields).
grant update (
  feedback_condition_rating, feedback_light_rating,
  feedback_layout_rating, feedback_price_rating, feedback_tags
) on table public.appointments to authenticated;

comment on column public.appointments.feedback_condition_rating is
  'Phase 53 optional post-viewing dimension rating 1-5: condition. Owner UI shows aggregates only, from n>=3.';
comment on column public.appointments.feedback_light_rating is
  'Phase 53 optional post-viewing dimension rating 1-5: natural light. Owner UI shows aggregates only, from n>=3.';
comment on column public.appointments.feedback_layout_rating is
  'Phase 53 optional post-viewing dimension rating 1-5: layout. Owner UI shows aggregates only, from n>=3.';
comment on column public.appointments.feedback_price_rating is
  'Phase 53 optional post-viewing dimension rating 1-5: price vs what was seen. Owner UI shows aggregates only, from n>=3.';
comment on column public.appointments.feedback_tags is
  'Phase 53 post-viewing tags from a fixed vocabulary (max 6). Owner UI shows aggregates only, from n>=3.';

-- A structured-only edit is still a FEEDBACK_SAVED audit event. This
-- replaces private.audit_appointment_flow() with the same logic plus
-- the Phase 53 columns in the feedback branch.
create or replace function private.audit_appointment_flow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_event text;
  event_reason text;
  event_metadata jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then
    next_event := 'REQUESTED';
    event_metadata := jsonb_build_object(
      'status', new.status,
      'booking_terms_version', new.booking_terms_version,
      'booking_terms_accepted_at', new.booking_terms_accepted_at,
      'privacy_notice_version', new.privacy_notice_version,
      'no_automatic_penalty', true,
      'actual_viewing_required_for_report', true
    );
  elsif new.status is distinct from old.status then
    next_event := case new.status
      when 'CONFIRMED' then 'CONFIRMED'
      when 'CHECKED_IN' then 'CHECKED_IN'
      when 'COMPLETED' then 'COMPLETED'
      when 'CANCELLED_BY_CLIENT' then 'CANCELLED_BY_CLIENT'
      when 'CANCELLED_BY_AGENT' then 'CANCELLED_BY_AGENT'
      when 'NO_SHOW' then 'NO_SHOW'
      else 'UPDATED'
    end;
    event_reason := case
      when new.status in ('CANCELLED_BY_CLIENT', 'CANCELLED_BY_AGENT') then new.cancellation_reason
      when new.status = 'NO_SHOW' then 'Clientul nu s-a prezentat până la expirarea perioadei de grație'
      else null
    end;
    event_metadata := jsonb_build_object('from_status', old.status, 'to_status', new.status);
  elsif new.start_at is distinct from old.start_at or new.end_at is distinct from old.end_at then
    next_event := 'RESCHEDULED';
    event_metadata := jsonb_build_object(
      'old_start_at', old.start_at, 'old_end_at', old.end_at,
      'new_start_at', new.start_at, 'new_end_at', new.end_at
    );
  elsif new.rating is distinct from old.rating
    or new.feedback is distinct from old.feedback
    or new.would_proceed is distinct from old.would_proceed
    or new.feedback_condition_rating is distinct from old.feedback_condition_rating
    or new.feedback_light_rating is distinct from old.feedback_light_rating
    or new.feedback_layout_rating is distinct from old.feedback_layout_rating
    or new.feedback_price_rating is distinct from old.feedback_price_rating
    or new.feedback_tags is distinct from old.feedback_tags
  then
    next_event := 'FEEDBACK_SAVED';
  else
    next_event := 'UPDATED';
  end if;

  insert into public.appointment_events(appointment_id, actor_id, event_type, reason, metadata)
  values (new.id, (select auth.uid()), next_event, event_reason, event_metadata);
  return new;
end;
$$;

commit;
