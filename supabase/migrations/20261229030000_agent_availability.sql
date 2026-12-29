-- Phase 7 slice 7: real viewing availability.
--
-- Before this, viewing booking used four invented staff members
-- (DEFAULT_STAFF in the app) and random localStorage slots, then
-- persisted a real appointment naming the invented person.
--
-- This migration adds the real model:
--   * public.agent_availability_windows — weekly working windows an
--     agent declares for themselves (ISO weekday, Europe/Bucharest
--     wall times, slot length + buffer). Admins manage anyone's.
--   * public.agent_availability_exceptions — a day off, or an extra
--     one-off window, per agent per date.
--   * public.viewing_availability(from, to, property_reference) —
--     security-definer read for authenticated clients: active
--     AGENT/ADMIN profiles (id, name, role only — no email/phone),
--     their windows/exceptions in range, and busy ranges from active
--     appointments (agent + times only, no client data). Clients
--     cannot read profiles or other people's appointments directly,
--     so slot computation happens app-side from this bounded payload.
--   * public.viewing_notify_recipients(appointment_id) — agent
--     emails for the notification fan-out, only for the appointment's
--     own client and only for a fresh PENDING request.
--   * Insert guard on appointments: a client booking that names a
--     staff_reference must name a real active AGENT/ADMIN profile
--     (uuid), and — once that agent has declared any window — the
--     requested interval must fall inside a declared window (or
--     extra exception) and not on a day off. Request-mode bookings
--     (staff_reference null) stay allowed: they are preferences an
--     agent confirms, not promised slots.
--
-- Idempotent: safe to re-run. Pre-migration grace in the app: the
-- RPC is missing, so booking becomes request-only (preferred date +
-- part of day, no promised person/slot) and the availability editor
-- shows an honest migration-pending state. Nothing is saved locally.

begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Weekly windows + exceptions
-- ---------------------------------------------------------------------------

create table if not exists public.agent_availability_windows (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.profiles(id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  slot_minutes integer not null default 60 check (slot_minutes between 15 and 240),
  buffer_minutes integer not null default 0 check (buffer_minutes between 0 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time),
  unique (agent_id, weekday, start_time, end_time)
);

create table if not exists public.agent_availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.profiles(id) on delete cascade,
  exception_date date not null,
  is_off boolean not null default true,
  start_time time,
  end_time time,
  slot_minutes integer not null default 60 check (slot_minutes between 15 and 240),
  buffer_minutes integer not null default 0 check (buffer_minutes between 0 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (is_off and start_time is null and end_time is null)
    or (not is_off and start_time is not null and end_time is not null and end_time > start_time)
  )
);

create unique index if not exists agent_availability_exceptions_off_uidx
  on public.agent_availability_exceptions(agent_id, exception_date)
  where is_off;
create index if not exists agent_availability_windows_agent_idx
  on public.agent_availability_windows(agent_id, weekday);
create index if not exists agent_availability_exceptions_agent_date_idx
  on public.agent_availability_exceptions(agent_id, exception_date);

alter table public.agent_availability_windows enable row level security;
alter table public.agent_availability_exceptions enable row level security;

drop policy if exists agent_availability_windows_own_or_admin
  on public.agent_availability_windows;
create policy agent_availability_windows_own_or_admin
on public.agent_availability_windows for all
to authenticated
using (
  (select public.is_admin_user())
  or (agent_id = (select auth.uid()) and (select public.is_agent_user()))
)
with check (
  (select public.is_admin_user())
  or (agent_id = (select auth.uid()) and (select public.is_agent_user()))
);

drop policy if exists agent_availability_exceptions_own_or_admin
  on public.agent_availability_exceptions;
create policy agent_availability_exceptions_own_or_admin
on public.agent_availability_exceptions for all
to authenticated
using (
  (select public.is_admin_user())
  or (agent_id = (select auth.uid()) and (select public.is_agent_user()))
)
with check (
  (select public.is_admin_user())
  or (agent_id = (select auth.uid()) and (select public.is_agent_user()))
);

revoke all on table public.agent_availability_windows from anon, authenticated;
revoke all on table public.agent_availability_exceptions from anon, authenticated;
grant select, insert, update, delete
  on table public.agent_availability_windows to authenticated;
grant select, insert, update, delete
  on table public.agent_availability_exceptions to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Bounded availability payload for booking clients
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
-- 3. Notification recipients (emails never leave through the client)
-- ---------------------------------------------------------------------------

create or replace function public.viewing_notify_recipients(p_appointment_id uuid)
returns table (email text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct profile.email
  from public.appointments appointment
  join public.profiles profile
    on profile.role in ('AGENT', 'ADMIN')
   and coalesce(profile.is_active, true)
   and profile.email is not null
   and (
     appointment.staff_reference is null
     or profile.id::text = appointment.staff_reference
   )
  where appointment.id = p_appointment_id
    and appointment.client_id = (select auth.uid())
    and appointment.status in ('PENDING', 'REQUESTED')
    and appointment.created_at > now() - interval '10 minutes';
$$;

revoke all on function public.viewing_notify_recipients(uuid) from public, anon;
grant execute on function public.viewing_notify_recipients(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Booking insert guard: real staff, inside declared availability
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
  has_windows boolean;
  inside boolean;
begin
  if is_service or new.staff_reference is null then
    return new;
  end if;

  -- A named staff member must be a real active agent/admin profile.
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

  -- Once the agent declared availability, bookings naming them must
  -- fall inside it. Agents with no windows yet can still be requested
  -- by name only through request mode (staff_reference null) — the
  -- app never offers their slots, so a named insert here is forged
  -- or stale; reject it rather than promise their time.
  select exists (
    select 1 from public.agent_availability_windows window
    where window.agent_id = agent_uuid and window.is_active
  ) or exists (
    select 1 from public.agent_availability_exceptions exception
    where exception.agent_id = agent_uuid and not exception.is_off
      and exception.exception_date >= current_date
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

  if exists (
    select 1 from public.agent_availability_exceptions exception
    where exception.agent_id = agent_uuid
      and exception.is_off
      and exception.exception_date = local_start::date
  ) then
    raise exception 'Agentul nu este disponibil în ziua aleasă. Alege alt interval.'
      using errcode = '23514';
  end if;

  select exists (
    select 1 from public.agent_availability_windows window
    where window.agent_id = agent_uuid
      and window.is_active
      and window.weekday = extract(isodow from local_start)::smallint
      and local_start::time >= window.start_time
      and local_end::time <= window.end_time
      and local_start::date = local_end::date
  ) or exists (
    select 1 from public.agent_availability_exceptions exception
    where exception.agent_id = agent_uuid
      and not exception.is_off
      and exception.exception_date = local_start::date
      and local_start::time >= exception.start_time
      and local_end::time <= exception.end_time
      and local_start::date = local_end::date
  ) into inside;

  if not inside then
    raise exception 'Intervalul nu este în disponibilitatea agentului. Alege alt interval.'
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
