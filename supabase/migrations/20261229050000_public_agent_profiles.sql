-- Public agent profiles (Phase 10 slice 1). Idempotent; apply manually
-- in timestamp order (10th queued migration). Code grace: until this is
-- applied the RPC is absent and /agenti shows an honest not-activated
-- state; no profile is ever public by default.
--
-- Privacy model:
-- - Opt-in only: public_profile defaults to false for every account,
--   including existing AGENT/ADMIN profiles. Nobody becomes public by
--   applying this migration.
-- - Only active AGENT/ADMIN profiles can opt in (trigger-enforced).
-- - The public RPC returns name, role, avatar, bio, company and license
--   (professional fields the agent already maintains) — never email or
--   phone, which stay private regardless of opt-in.
-- - Response-time aggregate is a median over leads with a recorded
--   first response, returned only when the sample is at least 5;
--   below that both the median and the sample size are null, so small
--   counts cannot be inferred.

alter table public.profiles
  add column if not exists public_profile boolean not null default false,
  add column if not exists public_slug text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_public_slug_format'
  ) then
    alter table public.profiles
      add constraint profiles_public_slug_format
      check (
        public_slug is null
        or (char_length(public_slug) between 3 and 80
            and public_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
      );
  end if;
end $$;

create unique index if not exists profiles_public_slug_unique
  on public.profiles (public_slug)
  where public_slug is not null;

create or replace function public.guard_public_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.public_profile and new.role not in ('AGENT', 'ADMIN') then
    raise exception 'Only AGENT or ADMIN profiles can be public';
  end if;
  if new.public_profile and new.public_slug is null then
    raise exception 'A public profile needs a public_slug';
  end if;
  -- The slug is the public URL; once set it is stable so shared links
  -- keep working. Admins (and service operations) may still change it.
  if old.public_slug is not null
     and new.public_slug is distinct from old.public_slug
     and (select auth.uid()) is not null
     and not public.is_admin_user() then
    raise exception 'public_slug cannot be changed once set';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_public_profile() from public;

drop trigger if exists guard_public_profile on public.profiles;
create trigger guard_public_profile
  before insert or update of public_profile, public_slug, role
  on public.profiles
  for each row execute function public.guard_public_profile();

create or replace function public.public_agent_profiles()
returns table (
  id uuid,
  slug text,
  name text,
  role text,
  avatar_url text,
  bio text,
  company_name text,
  license_number text,
  response_median_minutes numeric,
  response_sample integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.public_slug,
    coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.name), '')),
    p.role,
    nullif(trim(p.avatar_url), ''),
    nullif(trim(p.bio), ''),
    nullif(trim(p.company_name), ''),
    nullif(trim(p.license_number), ''),
    case when stats.sample >= 5 then stats.median_minutes end,
    case when stats.sample >= 5 then stats.sample end
  from public.profiles p
  left join lateral (
    select
      count(*)::integer as sample,
      percentile_cont(0.5) within group (
        order by extract(epoch from (l.first_response_at - l.created_at)) / 60.0
      ) as median_minutes
    from public.leads l
    where l.agent_id = p.id
      and l.first_response_at is not null
      and l.first_response_at >= l.created_at
  ) stats on true
  where p.public_profile
    and p.role in ('AGENT', 'ADMIN')
    and coalesce(p.is_active, true)
    and p.public_slug is not null
    and coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.name), '')) is not null
  order by 3;
$$;

revoke all on function public.public_agent_profiles() from public;
grant execute on function public.public_agent_profiles() to anon, authenticated;

comment on column public.profiles.public_profile is
  'Opt-in public agent page at /agenti/<public_slug>. Default false; email/phone are never exposed.';
