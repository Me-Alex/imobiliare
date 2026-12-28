-- Phase 5 slice 1: listing trust fields on public.properties.
--
-- Declared transparency data (commission, monthly costs, energy class /
-- certificate, cadastre/intabulare, documents availability, responsible
-- person) plus admin-only verification state. Column names are the
-- snake_case mirrors of the camelCase fields the app already reads
-- (commissionPercent, monthlyCosts, energyClass, cadastralNumber,
-- verifiedAt, ...). See src/lib/trust-fields.ts and docs/data-model.md.
--
-- Access model (existing RLS on public.properties already covers rows:
-- public read of PUBLISHED, owner/agent read+write own, admin manage all).
-- RLS cannot restrict individual columns, so the trigger below is the
-- column-level guard:
--   * only an admin (or a trusted service operation without a user JWT)
--     may set/change the trust_verification_* / trust_verified_* columns;
--   * editing declared trust values after a review resets the listing to
--     UNVERIFIED, so a stale "Verificat" can never survive a value change.
--
-- Idempotent: safe to re-run. The app tolerates this migration not being
-- applied yet (reads/writes fall back to the pre-trust shape).

begin;

alter table public.properties
  add column if not exists responsible_name text,
  add column if not exists responsible_role text,
  add column if not exists commission_type text,
  add column if not exists commission_percent numeric,
  add column if not exists commission_amount numeric,
  add column if not exists commission_currency text,
  add column if not exists commission_payer text,
  add column if not exists commission_note text,
  add column if not exists monthly_costs numeric,
  add column if not exists monthly_costs_currency text,
  add column if not exists energy_class text,
  add column if not exists energy_certificate_number text,
  add column if not exists energy_certificate_expires_at date,
  add column if not exists cadastre_status text,
  add column if not exists cadastral_number text,
  add column if not exists documents_status text,
  add column if not exists trust_verification_status text not null default 'UNVERIFIED',
  add column if not exists trust_verified_at timestamptz,
  add column if not exists trust_reviewed_at timestamptz,
  add column if not exists trust_verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists trust_verification_note text;

do $$
declare
  constraint_name text;
  constraint_sql text;
begin
  for constraint_name, constraint_sql in
    select * from (values
      ('properties_responsible_role_check',
       'check (responsible_role is null or responsible_role in (''OWNER'', ''AGENT''))'),
      ('properties_responsible_name_length_check',
       'check (responsible_name is null or char_length(responsible_name) <= 120)'),
      ('properties_commission_type_check',
       'check (commission_type is null or commission_type in (''PERCENT'', ''FIXED'', ''NONE''))'),
      ('properties_commission_percent_check',
       'check (commission_percent is null or (commission_percent > 0 and commission_percent <= 30))'),
      ('properties_commission_amount_check',
       'check (commission_amount is null or (commission_amount > 0 and commission_amount <= 10000000))'),
      ('properties_commission_currency_check',
       'check (commission_currency is null or commission_currency in (''EUR'', ''RON''))'),
      ('properties_commission_payer_check',
       'check (commission_payer is null or commission_payer in (''BUYER'', ''SELLER'', ''SHARED'', ''TENANT'', ''LANDLORD''))'),
      ('properties_commission_note_length_check',
       'check (commission_note is null or char_length(commission_note) <= 500)'),
      ('properties_commission_consistency_check',
       'check ((commission_type is null and commission_percent is null and commission_amount is null)
               or (commission_type = ''PERCENT'' and commission_percent is not null and commission_amount is null)
               or (commission_type = ''FIXED'' and commission_amount is not null and commission_percent is null)
               or (commission_type = ''NONE'' and commission_percent is null and commission_amount is null))'),
      ('properties_monthly_costs_check',
       'check (monthly_costs is null or (monthly_costs >= 0 and monthly_costs <= 100000))'),
      ('properties_monthly_costs_currency_check',
       'check (monthly_costs_currency is null or monthly_costs_currency in (''EUR'', ''RON''))'),
      ('properties_energy_class_check',
       'check (energy_class is null or energy_class in (''A'', ''B'', ''C'', ''D'', ''E'', ''F'', ''G''))'),
      ('properties_cadastre_status_check',
       'check (cadastre_status is null or cadastre_status in (''REGISTERED'', ''PENDING'', ''NOT_REGISTERED''))'),
      ('properties_documents_status_check',
       'check (documents_status is null or documents_status in (''AVAILABLE'', ''PARTIAL'', ''NOT_AVAILABLE''))'),
      ('properties_trust_verification_status_check',
       'check (trust_verification_status in (''UNVERIFIED'', ''VERIFIED'', ''REJECTED''))'),
      ('properties_trust_verified_requires_date_check',
       'check (trust_verification_status <> ''VERIFIED'' or trust_verified_at is not null)'),
      ('properties_trust_note_length_check',
       'check (trust_verification_note is null or char_length(trust_verification_note) <= 1000)')
    ) as checks(name, definition)
  loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.properties'::regclass
        and conname = constraint_name
    ) then
      execute format(
        'alter table public.properties add constraint %I %s',
        constraint_name, constraint_sql
      );
    end if;
  end loop;
end $$;

-- Admin verification queue: unverified/rejected listings, freshest first.
create index if not exists properties_trust_verification_idx
  on public.properties (trust_verification_status, updated_at desc);

create or replace function public.protect_property_trust_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  declared_changed boolean;
  verification_changed boolean;
begin
  -- Trusted service operations do not carry an end-user JWT.
  if (select auth.uid()) is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.is_admin_user() and (
      coalesce(new.trust_verification_status, 'UNVERIFIED') <> 'UNVERIFIED'
      or new.trust_verified_at is not null
      or new.trust_reviewed_at is not null
      or new.trust_verified_by is not null
      or new.trust_verification_note is not null
    ) then
      raise exception 'Only an administrator can set listing trust verification';
    end if;
    return new;
  end if;

  verification_changed :=
    new.trust_verification_status is distinct from old.trust_verification_status
    or new.trust_verified_at is distinct from old.trust_verified_at
    or new.trust_reviewed_at is distinct from old.trust_reviewed_at
    or new.trust_verified_by is distinct from old.trust_verified_by
    or new.trust_verification_note is distinct from old.trust_verification_note;

  if verification_changed and not public.is_admin_user() then
    raise exception 'Only an administrator can change listing trust verification';
  end if;

  declared_changed :=
    new.responsible_name is distinct from old.responsible_name
    or new.responsible_role is distinct from old.responsible_role
    or new.commission_type is distinct from old.commission_type
    or new.commission_percent is distinct from old.commission_percent
    or new.commission_amount is distinct from old.commission_amount
    or new.commission_currency is distinct from old.commission_currency
    or new.commission_payer is distinct from old.commission_payer
    or new.commission_note is distinct from old.commission_note
    or new.monthly_costs is distinct from old.monthly_costs
    or new.monthly_costs_currency is distinct from old.monthly_costs_currency
    or new.energy_class is distinct from old.energy_class
    or new.energy_certificate_number is distinct from old.energy_certificate_number
    or new.energy_certificate_expires_at is distinct from old.energy_certificate_expires_at
    or new.cadastre_status is distinct from old.cadastre_status
    or new.cadastral_number is distinct from old.cadastral_number
    or new.documents_status is distinct from old.documents_status;

  -- A value change invalidates any earlier review, whoever made it,
  -- unless the same update is the admin review itself.
  if declared_changed and not verification_changed
     and old.trust_verification_status <> 'UNVERIFIED' then
    new.trust_verification_status := 'UNVERIFIED';
    new.trust_verified_at := null;
    new.trust_reviewed_at := null;
    new.trust_verified_by := null;
    new.trust_verification_note := null;
  end if;

  return new;
end;
$$;

revoke all on function public.protect_property_trust_verification() from public;

drop trigger if exists protect_property_trust_verification on public.properties;
create trigger protect_property_trust_verification
  before insert or update on public.properties
  for each row
  execute function public.protect_property_trust_verification();

comment on column public.properties.trust_verification_status is
  'Admin review of declared trust fields: UNVERIFIED (default), VERIFIED, REJECTED. Only admins may change it (trigger-enforced).';
comment on column public.properties.trust_verified_at is
  'When an admin verified the declared trust fields. Required for VERIFIED; the public UI shows Verificat only with status + this date.';
comment on column public.properties.commission_type is
  'Declared commission shape: PERCENT (commission_percent), FIXED (commission_amount+currency), NONE (no commission). Null = not published.';

commit;
