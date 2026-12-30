-- Phase 21: rental terms on public.properties.
--
-- Declared rental conditions (deposit, rent in advance, minimum lease
-- term, utilities included or separate, furnishing, availability, pets,
-- free-text terms) join the Phase 5 listing trust fields: same declared
-- vs admin-verified model, same write path (PATCH /api/properties/trust),
-- same validation in src/lib/trust-fields.ts. A declared deposit of 0
-- means "fără garanție"; null means not published — nothing is inferred
-- from the description.
--
-- This is the 12th migration in the apply queue: apply after
-- 20261229060000_agent_reviews.sql, in timestamp order with the rest.
-- Idempotent: safe to re-run. Pre-migration grace: the app selects the
-- trust columns together, so until this is applied the extended select
-- fails with a missing-column error and reads fall back to the base
-- shape (trust fields honestly absent), and trust writes answer 503
-- instead of pretending to save. Apply the queued migrations together
-- to avoid that degraded window.
--
-- The protect_property_trust_verification trigger from Phase 5 is
-- replaced so editing rental terms also resets an earlier admin review:
-- a stale "Verificat" must never survive a changed deposit or lease term.

begin;

alter table public.properties
  add column if not exists rental_deposit_amount numeric,
  add column if not exists rental_deposit_currency text,
  add column if not exists rental_advance_months integer,
  add column if not exists rental_lease_term_months integer,
  add column if not exists rental_utilities_status text,
  add column if not exists rental_utilities_note text,
  add column if not exists rental_furnished_status text,
  add column if not exists rental_available_from date,
  add column if not exists rental_pets_allowed boolean,
  add column if not exists rental_terms_note text;

do $$
declare
  constraint_name text;
  constraint_sql text;
begin
  for constraint_name, constraint_sql in
    select * from (values
      ('properties_rental_deposit_amount_check',
       'check (rental_deposit_amount is null or (rental_deposit_amount >= 0 and rental_deposit_amount <= 1000000))'),
      ('properties_rental_deposit_currency_check',
       'check (rental_deposit_currency is null or rental_deposit_currency in (''EUR'', ''RON''))'),
      ('properties_rental_deposit_consistency_check',
       'check ((rental_deposit_amount is null and rental_deposit_currency is null)
               or (rental_deposit_amount is not null and rental_deposit_currency is not null))'),
      ('properties_rental_advance_months_check',
       'check (rental_advance_months is null or (rental_advance_months >= 0 and rental_advance_months <= 12))'),
      ('properties_rental_lease_term_months_check',
       'check (rental_lease_term_months is null or (rental_lease_term_months >= 1 and rental_lease_term_months <= 120))'),
      ('properties_rental_utilities_status_check',
       'check (rental_utilities_status is null or rental_utilities_status in (''INCLUDED'', ''PARTIALLY_INCLUDED'', ''EXCLUDED''))'),
      ('properties_rental_utilities_note_length_check',
       'check (rental_utilities_note is null or char_length(rental_utilities_note) <= 500)'),
      ('properties_rental_furnished_status_check',
       'check (rental_furnished_status is null or rental_furnished_status in (''FURNISHED'', ''PARTIALLY_FURNISHED'', ''UNFURNISHED''))'),
      ('properties_rental_available_from_check',
       'check (rental_available_from is null or (rental_available_from >= date ''2000-01-01'' and rental_available_from <= date ''2100-12-31''))'),
      ('properties_rental_terms_note_length_check',
       'check (rental_terms_note is null or char_length(rental_terms_note) <= 500)')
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

-- Same guard as Phase 5, with the rental columns added to the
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
    or new.rental_terms_note is distinct from old.rental_terms_note;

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

comment on column public.properties.rental_deposit_amount is
  'Declared rental deposit; 0 = fără garanție, null = not published. Currency is required alongside it.';
comment on column public.properties.rental_utilities_status is
  'Declared utilities arrangement: INCLUDED / PARTIALLY_INCLUDED / EXCLUDED relative to the rent. Null = not published.';
comment on column public.properties.rental_lease_term_months is
  'Declared minimum lease term in months. Null = not published.';

commit;
