-- Phase 6 slice 3: signing-provider envelope fields (eIDAS-ready).
-- Idempotent; apply manually in Supabase SQL editor AFTER the five
-- Phase 5 migrations (20261228120000 .. 20261228160000). Code does not
-- require these columns (pre-migration grace: internal click-to-sign
-- keeps working exactly as before).
--
-- Existing rows default to provider='internal', signature_level='SIMPLE'
-- which is the truth: every signature recorded so far is click-to-sign.

alter table public.document_signers
  add column if not exists provider text not null default 'internal',
  add column if not exists provider_envelope_id text,
  add column if not exists provider_status text,
  add column if not exists provider_ref text,
  add column if not exists signature_level text not null default 'SIMPLE',
  add column if not exists webhook_last_event_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'document_signers_provider_check'
  ) then
    alter table public.document_signers
      add constraint document_signers_provider_check
      check (provider in ('internal', 'external'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'document_signers_signature_level_check'
  ) then
    alter table public.document_signers
      add constraint document_signers_signature_level_check
      check (signature_level in ('SIMPLE', 'ADVANCED', 'QUALIFIED'));
  end if;

  -- An external signature claim must carry the vendor envelope id;
  -- prevents labelling a click-to-sign row as qualified after the fact.
  if not exists (
    select 1 from pg_constraint
    where conname = 'document_signers_external_envelope_check'
  ) then
    alter table public.document_signers
      add constraint document_signers_external_envelope_check
      check (
        provider = 'internal'
        or (provider_envelope_id is not null and signature_method = 'EXTERNAL_PROVIDER')
      );
  end if;
end $$;

create index if not exists document_signers_envelope_idx
  on public.document_signers(provider_envelope_id)
  where provider_envelope_id is not null;

-- Rollback (manual):
--   drop index if exists public.document_signers_envelope_idx;
--   alter table public.document_signers
--     drop constraint if exists document_signers_external_envelope_check,
--     drop constraint if exists document_signers_signature_level_check,
--     drop constraint if exists document_signers_provider_check,
--     drop column if exists webhook_last_event_at,
--     drop column if exists signature_level,
--     drop column if exists provider_ref,
--     drop column if exists provider_status,
--     drop column if exists provider_envelope_id,
--     drop column if exists provider;
