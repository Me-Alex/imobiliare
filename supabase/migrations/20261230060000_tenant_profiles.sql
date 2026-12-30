-- Phase 44: tenant (renter application) profiles with opt-in sharing.
-- Idempotent; apply manually in timestamp order (20th queued migration).
-- Code grace: until this is applied the table/RPC are absent and the
-- profile tab + shared page show an honest not-activated / inactive
-- state; nothing is saved or shared pre-migration.
--
-- Privacy model:
-- - Private by default: share_enabled defaults false and shared_fields
--   defaults empty for every account. Applying this migration shares
--   nothing and creates no profile rows.
-- - Own-only RLS, deliberately WITHOUT the admin override profiles
--   has: a renter application (income band, household, pets, smoking)
--   is the owner's data; support access would need its own decision.
-- - Field-level opt-in: the public RPC returns a field only when its
--   key is in shared_fields. Email/phone are keys like any other and
--   are returned ONLY when explicitly included — never implicitly.
-- - Bearer share link: only the SHA-256 hash of the token is stored;
--   the raw token is shown once in the UI. Disabling sharing, rotating
--   the token, or expiry makes the RPC return nothing.
-- - No verification columns exist: every value is self-declared, and
--   there is no verified badge, score or ranking to invent from them.

begin;

create table if not exists public.tenant_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  intro text,
  household_size integer,
  has_pets boolean,
  smoking boolean,
  employment_status text,
  occupation text,
  income_band text,
  monthly_budget_max numeric,
  budget_currency text not null default 'EUR',
  move_in_date date,
  lease_term_months integer,
  preferred_zones text[] not null default '{}',
  references_note text,
  share_enabled boolean not null default false,
  shared_fields text[] not null default '{}',
  share_token_hash text,
  share_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Re-runnable on a partially-created table from an interrupted apply.
alter table public.tenant_profiles
  add column if not exists intro text,
  add column if not exists household_size integer,
  add column if not exists has_pets boolean,
  add column if not exists smoking boolean,
  add column if not exists employment_status text,
  add column if not exists occupation text,
  add column if not exists income_band text,
  add column if not exists monthly_budget_max numeric,
  add column if not exists budget_currency text not null default 'EUR',
  add column if not exists move_in_date date,
  add column if not exists lease_term_months integer,
  add column if not exists preferred_zones text[] not null default '{}',
  add column if not exists references_note text,
  add column if not exists share_enabled boolean not null default false,
  add column if not exists shared_fields text[] not null default '{}',
  add column if not exists share_token_hash text,
  add column if not exists share_expires_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

do $$
declare
  constraint_name text;
  constraint_def text;
begin
  for constraint_name, constraint_def in
    select * from (values
      ('tenant_profiles_intro_length',
       'check (intro is null or char_length(intro) <= 1000)'),
      ('tenant_profiles_household_range',
       'check (household_size is null or household_size between 1 and 20)'),
      ('tenant_profiles_employment_check',
       'check (employment_status is null or employment_status in '
       || '(''employed'', ''self_employed'', ''student'', ''retired'', ''other''))'),
      ('tenant_profiles_occupation_length',
       'check (occupation is null or char_length(occupation) <= 120)'),
      ('tenant_profiles_income_band_check',
       'check (income_band is null or income_band in '
       || '(''under_1000'', ''1000_2000'', ''2000_3500'', ''3500_5000'', ''over_5000''))'),
      ('tenant_profiles_budget_range',
       'check (monthly_budget_max is null '
       || 'or (monthly_budget_max > 0 and monthly_budget_max <= 100000))'),
      ('tenant_profiles_budget_currency_check',
       'check (budget_currency in (''EUR'', ''RON''))'),
      ('tenant_profiles_lease_term_range',
       'check (lease_term_months is null or lease_term_months between 1 and 120)'),
      ('tenant_profiles_zones_count',
       'check (cardinality(preferred_zones) <= 10)'),
      ('tenant_profiles_references_length',
       'check (references_note is null or char_length(references_note) <= 300)'),
      -- Only known shareable keys may ever be selected; email/phone are
      -- explicit keys in this list, not implicit additions.
      ('tenant_profiles_shared_fields_check',
       'check (shared_fields <@ array[''name'', ''intro'', ''household'', '
       || '''pets'', ''smoking'', ''employment'', ''occupation'', ''incomeBand'', '
       || '''budget'', ''moveIn'', ''leaseTerm'', ''zones'', ''references'', '
       || '''email'', ''phone'']::text[])'),
      ('tenant_profiles_token_hash_format',
       'check (share_token_hash is null or share_token_hash ~ ''^[0-9a-f]{64}$'')'),
      -- Sharing can only be on with a token and at least one field.
      ('tenant_profiles_share_requires_token_and_fields',
       'check (not share_enabled '
       || 'or (share_token_hash is not null and cardinality(shared_fields) > 0))')
    ) as checks(name, definition)
  loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.tenant_profiles'::regclass
        and conname = constraint_name
    ) then
      execute format(
        'alter table public.tenant_profiles add constraint %I %s',
        constraint_name, constraint_def
      );
    end if;
  end loop;
end $$;

create unique index if not exists tenant_profiles_share_token_hash_unique
  on public.tenant_profiles (share_token_hash)
  where share_token_hash is not null;

alter table public.tenant_profiles enable row level security;

drop policy if exists tenant_profiles_own on public.tenant_profiles;
create policy tenant_profiles_own
on public.tenant_profiles for all
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

revoke all on table public.tenant_profiles from anon, authenticated;
grant select, insert, update, delete
  on table public.tenant_profiles to authenticated;

-- Shared read: token hash in, explicitly-selected fields out. Every
-- non-selected field is null in the result, including email/phone.
-- Disabled, expired, unknown-token and inactive-account cases all
-- return no row, so the endpoint cannot distinguish them.
create or replace function public.shared_tenant_profile(p_token_hash text)
returns table (
  shared_fields text[],
  share_enabled boolean,
  share_expires_at timestamptz,
  name text,
  email text,
  phone text,
  intro text,
  household_size integer,
  has_pets boolean,
  smoking boolean,
  employment_status text,
  occupation text,
  income_band text,
  monthly_budget_max numeric,
  budget_currency text,
  move_in_date date,
  lease_term_months integer,
  preferred_zones text[],
  references_note text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.shared_fields,
    t.share_enabled,
    t.share_expires_at,
    case when 'name' = any (t.shared_fields)
      then coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.name), '')) end,
    case when 'email' = any (t.shared_fields)
      then nullif(trim(p.email), '') end,
    case when 'phone' = any (t.shared_fields)
      then nullif(trim(p.phone), '') end,
    case when 'intro' = any (t.shared_fields) then t.intro end,
    case when 'household' = any (t.shared_fields) then t.household_size end,
    case when 'pets' = any (t.shared_fields) then t.has_pets end,
    case when 'smoking' = any (t.shared_fields) then t.smoking end,
    case when 'employment' = any (t.shared_fields) then t.employment_status end,
    case when 'occupation' = any (t.shared_fields) then t.occupation end,
    case when 'incomeBand' = any (t.shared_fields) then t.income_band end,
    case when 'budget' = any (t.shared_fields) then t.monthly_budget_max end,
    case when 'budget' = any (t.shared_fields) then t.budget_currency end,
    case when 'moveIn' = any (t.shared_fields) then t.move_in_date end,
    case when 'leaseTerm' = any (t.shared_fields) then t.lease_term_months end,
    case when 'zones' = any (t.shared_fields) then t.preferred_zones end,
    case when 'references' = any (t.shared_fields) then t.references_note end
  from public.tenant_profiles t
  join public.profiles p on p.id = t.user_id
  where p_token_hash ~ '^[0-9a-f]{64}$'
    and t.share_token_hash = p_token_hash
    and t.share_enabled
    and cardinality(t.shared_fields) > 0
    and (t.share_expires_at is null or t.share_expires_at > now())
    and coalesce(p.is_active, true)
  limit 1;
$$;

revoke all on function public.shared_tenant_profile(text) from public;
grant execute on function public.shared_tenant_profile(text)
  to anon, authenticated;

comment on table public.tenant_profiles is
  'Renter application profile (Phase 44). Private by default, own-only RLS (no admin override); sharing is field-level opt-in via a hash-stored bearer token. All values self-declared, never verified.';
comment on column public.tenant_profiles.shared_fields is
  'Explicitly selected shareable keys. Email/phone appear only when their keys are present here.';
comment on column public.tenant_profiles.share_token_hash is
  'SHA-256 hex of the share token. The raw token is shown once and never stored.';

commit;
