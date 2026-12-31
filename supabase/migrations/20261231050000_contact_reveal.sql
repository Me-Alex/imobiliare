-- Phase 83: agent contact reveal — opt-in, logged, rate-limited in app.
--
-- Queue position: 32nd migration to apply manually, after
-- 20261231040000_listing_moderation.sql. Never applied by the app.
--
-- profiles.phone/email already exist and are never in public payloads.
-- This adds the opt-in flag (default false — nobody is opted in by
-- this migration), the disclosure log, and the SECURITY DEFINER RPC
-- that is the ONLY path returning another profile's contact: it
-- checks caller authenticated, target active AGENT/ADMIN, opt-in on,
-- contact recorded; inserts the log row; then returns the contact.
-- Disclosure and logging are one operation — no unlogged reveal.
-- Grace: before this migration the route answers 503
-- migration_pending and the UI keeps the contact form only.
-- Idempotent: safe to re-run.

begin;

alter table public.profiles
  add column if not exists contact_reveal_opt_in boolean not null default false;

create table if not exists public.contact_reveal_log (
  id uuid primary key default gen_random_uuid(),
  revealer_id uuid not null references public.profiles(id) on delete cascade,
  agent_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid references public.properties(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists contact_reveal_log_agent_idx
  on public.contact_reveal_log (agent_id, created_at desc);
create index if not exists contact_reveal_log_revealer_idx
  on public.contact_reveal_log (revealer_id, created_at desc);

alter table public.contact_reveal_log enable row level security;
revoke all on table public.contact_reveal_log from anon, authenticated;
grant select on table public.contact_reveal_log to authenticated;

-- The agent whose contact was revealed and admins can read the log;
-- the revealer can read own reveals. No insert/update/delete policy:
-- only the RPC (definer) writes.
drop policy if exists contact_reveal_log_agent_read on public.contact_reveal_log;
create policy contact_reveal_log_agent_read
  on public.contact_reveal_log for select to authenticated
  using (agent_id = (select auth.uid()) or revealer_id = (select auth.uid()) or public.is_admin_user());

create or replace function public.reveal_agent_contact(p_agent_id uuid, p_property_id uuid default null)
returns table (phone text, email text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent public.profiles;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_agent from public.profiles where id = p_agent_id;
  if not found
     or v_agent.role not in ('AGENT', 'ADMIN')
     or coalesce(v_agent.is_active, true) = false then
    raise exception 'agent_not_available';
  end if;
  if coalesce(v_agent.contact_reveal_opt_in, false) = false then
    raise exception 'contact_not_opted_in';
  end if;
  if nullif(trim(coalesce(v_agent.phone, '')), '') is null
     and nullif(trim(coalesce(v_agent.email, '')), '') is null then
    raise exception 'contact_not_recorded';
  end if;
  insert into public.contact_reveal_log (revealer_id, agent_id, property_id)
  values ((select auth.uid()), p_agent_id, p_property_id);
  return query select nullif(trim(v_agent.phone), ''), nullif(trim(v_agent.email), '');
end;
$$;

revoke all on function public.reveal_agent_contact(uuid, uuid) from public, anon;
grant execute on function public.reveal_agent_contact(uuid, uuid) to authenticated;

comment on table public.contact_reveal_log is
  'Phase 83: one row per successful agent-contact disclosure, written only by reveal_agent_contact in the same operation as the disclosure. Failed attempts are rate-limited in the app, not logged.';

commit;
