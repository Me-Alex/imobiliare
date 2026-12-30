-- Phase 35: agent availability depth.
--
-- Builds on Phase 7 slice 7 (20261229030000) and the Phase 24 planner:
--   * public.agent_availability_recurring_exceptions — recurring days
--     off / extra windows (e.g. every Friday off, extra Saturday every
--     second week) between start_date and end_date (null = open-ended).
--     Occurrences are anchor_date + multiples of interval_weeks;
--     anchor_date must fall on the declared weekday (check below via
--     extract(isodow ...)). A one-off exception for the same agent and
--     date overrides the recurring rule that day, in the app slot
--     generator and in the booking guard alike.
--   * Buffer enforcement: buffer_minutes was only slot-grid spacing.
--     The app now also keeps the buffer clear around existing
--     appointments, and the booking guard below rejects a named
--     booking that overlaps an active appointment or sits inside the
--     declared buffer of every window that contains it.
--   * public.agent_calendar_feed_tokens + public.agent_calendar_feed()
--     — subscribable read-only .ics feed. Only the SHA-256 hash of
--     the token is stored; the raw token is shown once in the UI and
--     cannot be recovered. Tokens are own-only under RLS (not even
--     admins manage a colleague's token: whoever generates it sees the
--     raw link). Revocation sets revoked_at and stops future fetches;
--     it cannot delete copies a calendar already downloaded. The feed
--     RPC returns property title, recorded address and status only —
--     no client name/email/phone, no notes.
--   * public.viewing_availability() is replaced to also return
--     recurring_exceptions; the old shape is otherwise unchanged.
--
-- This is the 16th migration in the apply queue: apply after
-- 20261230010000_project_developer_fields.sql, in timestamp order
-- with the rest. Idempotent: safe to re-run. Pre-migration grace:
-- the old RPC has no recurring_exceptions field, so the app treats
-- recurring rules as none declared; the staff editor's recurring and
-- feed panels show an honest migration-pending state and save
-- nothing; the feed route answers 503 rather than an empty calendar.
-- Nothing is stored locally as a substitute.

begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Recurring exceptions
-- ---------------------------------------------------------------------------

create table if not exists public.agent_availability_recurring_exceptions (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.profiles(id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  interval_weeks smallint not null default 1 check (interval_weeks between 1 and 4),
  anchor_date date not null,
  start_date date not null,
  end_date date,
  is_off boolean not null default true,
  start_time time,
  end_time time,
  slot_minutes integer not null default 60 check (slot_minutes between 15 and 240),
  buffer_minutes integer not null default 0 check (buffer_minutes between 0 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  check (extract(isodow from anchor_date)::smallint = weekday),
  check (
    (is_off and start_time is null and end_time is null)
    or (not is_off and start_time is not null and end_time is not null and end_time > start_time)
  )
);

create index if not exists agent_availability_recurring_agent_idx
  on public.agent_availability_recurring_exceptions(agent_id, weekday);

alter table public.agent_availability_recurring_exceptions enable row level security;

drop policy if exists agent_availability_recurring_own_or_admin
  on public.agent_availability_recurring_exceptions;
create policy agent_availability_recurring_own_or_admin
on public.agent_availability_recurring_exceptions for all
to authenticated
using (
  (select public.is_admin_user())
  or (agent_id = (select auth.uid()) and (select public.is_agent_user()))
)
with check (
  (select public.is_admin_user())
  or (agent_id = (select auth.uid()) and (select public.is_agent_user()))
);

revoke all on table public.agent_availability_recurring_exceptions from anon, authenticated;
grant select, insert, update, delete
  on table public.agent_availability_recurring_exceptions to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Calendar feed tokens (hash only, own-only)
-- ---------------------------------------------------------------------------

create table if not exists public.agent_calendar_feed_tokens (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_prefix text not null check (char_length(token_prefix) between 1 and 16),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);

create index if not exists agent_calendar_feed_tokens_agent_idx
  on public.agent_calendar_feed_tokens(agent_id, created_at desc);

alter table public.agent_calendar_feed_tokens enable row level security;

-- Own-only, deliberately without the admin override the availability
-- tables have: generating a token means seeing the raw feed link, so
-- nobody generates or revokes a colleague's.
drop policy if exists agent_calendar_feed_tokens_own
  on public.agent_calendar_feed_tokens;
create policy agent_calendar_feed_tokens_own
on public.agent_calendar_feed_tokens for all
to authenticated
using (
  agent_id = (select auth.uid())
  and ((select public.is_agent_user()) or (select public.is_admin_user()))
)
with check (
  agent_id = (select auth.uid())
  and ((select public.is_agent_user()) or (select public.is_admin_user()))
);

revoke all on table public.agent_calendar_feed_tokens from anon, authenticated;
grant select, insert, update, delete
  on table public.agent_calendar_feed_tokens to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Feed read: token hash in, bounded schedule out (no client data)
-- ---------------------------------------------------------------------------

create or replace function public.agent_calendar_feed(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  feed_token public.agent_calendar_feed_tokens%rowtype;
  agent_name text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select token.* into feed_token
  from public.agent_calendar_feed_tokens token
  join public.profiles profile on profile.id = token.agent_id
  where token.token_hash = p_token_hash
    and token.revoked_at is null
    and profile.role in ('AGENT', 'ADMIN')
    and coalesce(profile.is_active, true);

  if not found then
    return null;
  end if;

  -- "Last fetched" for the agent's own honesty check; throttled so a
  -- polling calendar does not write on every fetch. This is a fetch
  -- timestamp, never a sync guarantee.
  update public.agent_calendar_feed_tokens
  set last_used_at = now()
  where id = feed_token.id
    and (last_used_at is null or last_used_at < now() - interval '1 hour');

  select coalesce(nullif(trim(profile.full_name), ''), nullif(trim(profile.name), ''), 'Agent HQS')
  into agent_name
  from public.profiles profile
  where profile.id = feed_token.agent_id;

  return jsonb_build_object(
    'agent_name', agent_name,
    'events', coalesce((
      select jsonb_agg(event order by event.start_at)
      from (
        select jsonb_build_object(
          'id', appointment.id,
          'property_title', coalesce(
            nullif(trim(appointment.property_title), ''),
            nullif(trim(property.title), '')
          ),
          'start_at', appointment.start_at,
          'end_at', appointment.end_at,
          'status', appointment.status,
          'location', nullif(trim(concat_ws(', ',
            nullif(trim(property.address), ''),
            nullif(trim(property.zone), ''),
            nullif(trim(property.city), '')
          )), ''),
          'updated_at', appointment.updated_at
        ) as event,
        appointment.start_at as start_at
        from public.appointments appointment
        left join public.properties property
          on property.id = appointment.property_id
        where appointment.staff_reference = feed_token.agent_id::text
          and appointment.status in ('PENDING', 'REQUESTED', 'CONFIRMED', 'CHECKED_IN')
          and appointment.start_at is not null
          and appointment.end_at is not null
          and appointment.end_at > appointment.start_at
          and appointment.start_at >= now() - interval '7 days'
          and appointment.start_at < now() + interval '90 days'
        order by appointment.start_at
        limit 500
      ) bounded
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.agent_calendar_feed(text) from public;
grant execute on function public.agent_calendar_feed(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Availability payload: same as Phase 7, plus recurring_exceptions
-- ---------------------------------------------------------------------------

create or replace function public.viewing_availability(
  p_from date,
  p_to date,
  p_property_reference text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  range_from date := greatest(coalesce(p_from, current_date), current_date - 1);
  range_to date := least(coalesce(p_to, current_date + 14), range_from + 31);
  preferred_agent uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required';
  end if;

  if p_property_reference is not null then
    select property.agent_id into preferred_agent
    from public.properties property
    where property.id::text = p_property_reference
       or property.slug = p_property_reference
    limit 1;
  end if;

  return jsonb_build_object(
    'agents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', profile.id,
        'name', coalesce(nullif(trim(profile.full_name), ''), nullif(trim(profile.name), ''), 'Agent HQS'),
        'role', profile.role
      ) order by profile.full_name nulls last, profile.id)
      from public.profiles profile
      where profile.role in ('AGENT', 'ADMIN')
        and coalesce(profile.is_active, true)
    ), '[]'::jsonb),
    'windows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'agent_id', window.agent_id,
        'weekday', window.weekday,
        'start_time', to_char(window.start_time, 'HH24:MI'),
        'end_time', to_char(window.end_time, 'HH24:MI'),
        'slot_minutes', window.slot_minutes,
        'buffer_minutes', window.buffer_minutes
      ))
      from public.agent_availability_windows window
      join public.profiles profile on profile.id = window.agent_id
      where window.is_active
        and profile.role in ('AGENT', 'ADMIN')
        and coalesce(profile.is_active, true)
    ), '[]'::jsonb),
    'exceptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'agent_id', exception.agent_id,
        'exception_date', exception.exception_date,
        'is_off', exception.is_off,
        'start_time', case when exception.start_time is null then null
                           else to_char(exception.start_time, 'HH24:MI') end,
        'end_time', case when exception.end_time is null then null
                         else to_char(exception.end_time, 'HH24:MI') end,
        'slot_minutes', exception.slot_minutes,
        'buffer_minutes', exception.buffer_minutes
      ))
      from public.agent_availability_exceptions exception
      where exception.exception_date between range_from and range_to
    ), '[]'::jsonb),
    'recurring_exceptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'agent_id', rule.agent_id,
        'weekday', rule.weekday,
        'interval_weeks', rule.interval_weeks,
        'anchor_date', rule.anchor_date,
        'start_date', rule.start_date,
        'end_date', rule.end_date,
        'is_off', rule.is_off,
        'start_time', case when rule.start_time is null then null
                           else to_char(rule.start_time, 'HH24:MI') end,
        'end_time', case when rule.end_time is null then null
                         else to_char(rule.end_time, 'HH24:MI') end,
        'slot_minutes', rule.slot_minutes,
        'buffer_minutes', rule.buffer_minutes
      ))
      from public.agent_availability_recurring_exceptions rule
      join public.profiles profile on profile.id = rule.agent_id
      where rule.is_active
        and profile.role in ('AGENT', 'ADMIN')
        and coalesce(profile.is_active, true)
        and rule.start_date <= range_to
        and (rule.end_date is null or rule.end_date >= range_from)
    ), '[]'::jsonb),
    'busy', coalesce((
      select jsonb_agg(jsonb_build_object(
        'agent_id', appointment.staff_reference,
        'start_at', appointment.start_at,
        'end_at', appointment.end_at
      ))
      from public.appointments appointment
      where appointment.staff_reference is not null
        and appointment.status in ('PENDING', 'REQUESTED', 'CONFIRMED', 'CHECKED_IN')
        and appointment.start_at < (range_to + 1)::timestamp at time zone 'Europe/Bucharest'
        and appointment.end_at > range_from::timestamp at time zone 'Europe/Bucharest'
    ), '[]'::jsonb),
    'preferred_agent_id', preferred_agent
  );
end;
$$;

revoke all on function public.viewing_availability(date, date, text) from public, anon;
grant execute on function public.viewing_availability(date, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Booking guard: recurring rules + buffer/overlap enforcement
-- ---------------------------------------------------------------------------

create or replace function private.guard_viewing_booking()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_service boolean := coalesce(current_setting('role', true), '')
    in ('postgres', 'service_role');
  agent_uuid uuid;
  local_start timestamp;
  local_end timestamp;
  local_date date;
  has_windows boolean;
  has_one_off boolean;
  inside boolean;
  buffered_ok boolean;
begin
  if is_service or new.staff_reference is null then
    return new;
  end if;

  begin
    agent_uuid := new.staff_reference::uuid;
  exception when invalid_text_representation then
    raise exception 'Agentul selectat nu există. Alege un agent din listă sau trimite o cerere fără agent.'
      using errcode = '23514';
  end;

  if not exists (
    select 1 from public.profiles profile
    where profile.id = agent_uuid
      and profile.role in ('AGENT', 'ADMIN')
      and coalesce(profile.is_active, true)
  ) then
    raise exception 'Agentul selectat nu există. Alege un agent din listă sau trimite o cerere fără agent.'
      using errcode = '23514';
  end if;

  select exists (
    select 1 from public.agent_availability_windows window
    where window.agent_id = agent_uuid and window.is_active
  ) or exists (
    select 1 from public.agent_availability_exceptions exception
    where exception.agent_id = agent_uuid and not exception.is_off
      and exception.exception_date >= current_date
  ) or exists (
    select 1 from public.agent_availability_recurring_exceptions rule
    where rule.agent_id = agent_uuid and rule.is_active and not rule.is_off
      and (rule.end_date is null or rule.end_date >= current_date)
  ) into has_windows;

  if not has_windows then
    raise exception 'Agentul nu și-a publicat disponibilitatea. Trimite o cerere cu ora preferată.'
      using errcode = '23514';
  end if;

  if new.start_at is null or new.end_at is null then
    raise exception 'Intervalul selectat nu este valid.' using errcode = '23514';
  end if;

  local_start := new.start_at at time zone 'Europe/Bucharest';
  local_end := new.end_at at time zone 'Europe/Bucharest';
  local_date := local_start::date;

  select exists (
    select 1 from public.agent_availability_exceptions exception
    where exception.agent_id = agent_uuid
      and exception.exception_date = local_date
  ) into has_one_off;

  -- Day off: a one-off off always blocks; a recurring off blocks
  -- unless a one-off exception overrides that date.
  if exists (
    select 1 from public.agent_availability_exceptions exception
    where exception.agent_id = agent_uuid
      and exception.is_off
      and exception.exception_date = local_date
  ) or (
    not has_one_off and exists (
      select 1 from public.agent_availability_recurring_exceptions rule
      where rule.agent_id = agent_uuid
        and rule.is_active
        and rule.is_off
        and rule.weekday = extract(isodow from local_date)::smallint
        and local_date >= rule.start_date
        and (rule.end_date is null or local_date <= rule.end_date)
        and (local_date - rule.anchor_date) % (7 * rule.interval_weeks) = 0
    )
  ) then
    raise exception 'Agentul nu este disponibil în ziua aleasă. Alege alt interval.'
      using errcode = '23514';
  end if;

  -- Containing sources, each with its declared buffer. The booking
  -- must fit inside at least one source AND keep that source's buffer
  -- clear of the agent's other active appointments (buffer 0 still
  -- forbids overlap, which the Phase 7 guard did not check).
  with sources as (
    select window.start_time, window.end_time, window.buffer_minutes
    from public.agent_availability_windows window
    where window.agent_id = agent_uuid
      and window.is_active
      and window.weekday = extract(isodow from local_start)::smallint
    union all
    select exception.start_time, exception.end_time, exception.buffer_minutes
    from public.agent_availability_exceptions exception
    where exception.agent_id = agent_uuid
      and not exception.is_off
      and exception.exception_date = local_date
    union all
    select rule.start_time, rule.end_time, rule.buffer_minutes
    from public.agent_availability_recurring_exceptions rule
    where not has_one_off
      and rule.agent_id = agent_uuid
      and rule.is_active
      and not rule.is_off
      and rule.weekday = extract(isodow from local_date)::smallint
      and local_date >= rule.start_date
      and (rule.end_date is null or local_date <= rule.end_date)
      and (local_date - rule.anchor_date) % (7 * rule.interval_weeks) = 0
  ),
  containing as (
    select source.buffer_minutes
    from sources source
    where local_start::date = local_end::date
      and local_start::time >= source.start_time
      and local_end::time <= source.end_time
  )
  select
    exists (select 1 from containing),
    exists (
      select 1 from containing
      where not exists (
        select 1 from public.appointments appointment
        where appointment.staff_reference = agent_uuid::text
          and appointment.id is distinct from new.id
          and appointment.status in ('PENDING', 'REQUESTED', 'CONFIRMED', 'CHECKED_IN')
          and appointment.start_at is not null
          and appointment.end_at is not null
          and appointment.start_at < new.end_at + make_interval(mins => containing.buffer_minutes)
          and new.start_at - make_interval(mins => containing.buffer_minutes) < appointment.end_at
      )
    )
  into inside, buffered_ok;

  if not inside then
    raise exception 'Intervalul nu este în disponibilitatea agentului. Alege alt interval.'
      using errcode = '23514';
  end if;

  if not buffered_ok then
    raise exception 'Intervalul este prea aproape de o altă vizionare a agentului. Alege alt interval.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_viewing_booking_trigger on public.appointments;
create trigger guard_viewing_booking_trigger
before insert on public.appointments
for each row execute function private.guard_viewing_booking();

revoke all on function private.guard_viewing_booking() from public, anon, authenticated;

commit;
