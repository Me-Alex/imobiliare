-- Phase 31: declared project / building / developer on public.properties.
--
-- Inventory finding: the platform had no building, project or developer
-- field anywhere before this phase (only year_built), so project pages
-- could not be derived without inventing projects from titles or
-- descriptions. These three opt-in declared names join the Phase 5/21
-- listing trust fields: same declared vs admin-verified model, same
-- write path (PATCH /api/properties/trust), same validation in
-- src/lib/trust-fields.ts. Null = not declared. A building without a
-- project is rejected in validation and by check constraint below;
-- a developer may be declared on its own. Grouping for /proiecte lives
-- in src/lib/projects.ts (declared project_name + city, demo excluded).
--
-- This is the 15th migration in the apply queue: apply after
-- 20261229090000_offer_terms_expiry.sql, in timestamp order with the
-- rest. Idempotent: safe to re-run. Pre-migration grace: the app
-- selects the trust columns together, so until this is applied the
-- extended select fails with a missing-column error and reads fall back
-- to the base shape (trust/project fields honestly absent, /proiecte
-- shows its empty state), and trust writes answer 503 instead of
-- pretending to save. Apply the queued migrations together to avoid
-- that degraded window.
--
-- The protect_property_trust_verification trigger is replaced so
-- editing project/building/developer also resets an earlier admin
-- review: a stale "Verificat" must never survive a changed developer.

begin;

alter table public.properties
  add column if not exists project_name text,
  add column if not exists building_name text,
  add column if not exists developer_name text;

do $$
declare
  constraint_name text;
  constraint_sql text;
begin
  for constraint_name, constraint_sql in
    select * from (values
      ('properties_project_name_length_check',
       'check (project_name is null or (char_length(btrim(project_name)) >= 1 and char_length(project_name) <= 120))'),
      ('properties_building_name_length_check',
       'check (building_name is null or (char_length(btrim(building_name)) >= 1 and char_length(building_name) <= 80))'),
      ('properties_developer_name_length_check',
       'check (developer_name is null or (char_length(btrim(developer_name)) >= 1 and char_length(developer_name) <= 120))'),
      ('properties_building_requires_project_check',
       'check (building_name is null or project_name is not null)')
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

create index if not exists properties_project_name_idx
  on public.properties (lower(project_name))
  where project_name is not null;

-- Same guard as Phase 5/21, with the project columns added to the
-- declared-change reset list. Verification columns stay admin-only.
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
    or new.documents_status is distinct from old.documents_status
    or new.rental_deposit_amount is distinct from old.rental_deposit_amount
    or new.rental_deposit_currency is distinct from old.rental_deposit_currency
    or new.rental_advance_months is distinct from old.rental_advance_months
    or new.rental_lease_term_months is distinct from old.rental_lease_term_months
    or new.rental_utilities_status is distinct from old.rental_utilities_status
    or new.rental_utilities_note is distinct from old.rental_utilities_note
    or new.rental_furnished_status is distinct from old.rental_furnished_status
    or new.rental_available_from is distinct from old.rental_available_from
    or new.rental_pets_allowed is distinct from old.rental_pets_allowed
    or new.rental_terms_note is distinct from old.rental_terms_note
    or new.project_name is distinct from old.project_name
    or new.building_name is distinct from old.building_name
    or new.developer_name is distinct from old.developer_name;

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

comment on column public.properties.project_name is
  'Declared residential project/ansamblu name (Phase 31, opt-in). Null = not declared; never inferred from title/description.';
comment on column public.properties.building_name is
  'Declared building/phase within the project. Requires project_name.';
comment on column public.properties.developer_name is
  'Declared developer name (opt-in). Null = not published.';

commit;
