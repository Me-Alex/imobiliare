-- Phase 82: listing moderation — report, admin takedown with reason, appeal.
--
-- Queue position: 31st migration to apply manually, after
-- 20261231030000_listing_freshness.sql (audit triggers write into
-- admin_audit_log, present since #19). Never applied by the app.
--
-- Honest scope: no automated detection. A report is a signed-in user's
-- claim; takedown/restore are admin decisions with a recorded reason;
-- the owner/agent may appeal a takedown once. Takedown sets
-- properties.status='ARCHIVED' (existing status vocabulary) and stamps
-- moderation_taken_down_at; the report keeps previous_status so a
-- restore returns the listing to exactly its prior state.
-- Audit: triggers log LISTING_REPORTED / LISTING_MODERATION_<status>
-- into admin_audit_log with status only — free-text reasons stay in
-- the report row, out of the audit viewer.
-- Grace: before this migration the routes answer 503
-- migration_pending and nothing is pretended recorded.
-- Idempotent: safe to re-run.

begin;

alter table public.properties
  add column if not exists moderation_taken_down_at timestamptz;

create table if not exists public.listing_reports (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in
    ('indisponibil','pret-gresit','informatii-false','fotografii-neconforme','duplicat','altul')),
  details text check (details is null or char_length(details) <= 1000),
  status text not null default 'OPEN'
    check (status in ('OPEN','DISMISSED','ACTIONED','APPEALED','RESTORED')),
  previous_status text,
  decision_reason text check (decision_reason is null or char_length(decision_reason) <= 1000),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  appeal_reason text check (appeal_reason is null or char_length(appeal_reason) <= 1000),
  appealed_by uuid references public.profiles(id) on delete set null,
  appealed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists listing_reports_status_idx
  on public.listing_reports (status, created_at desc);
create index if not exists listing_reports_property_idx
  on public.listing_reports (property_id, created_at desc);
-- One open report per reporter per listing (no report flooding).
create unique index if not exists listing_reports_one_open_idx
  on public.listing_reports (reporter_id, property_id)
  where status in ('OPEN', 'APPEALED');

alter table public.listing_reports enable row level security;
revoke all on table public.listing_reports from anon, authenticated;
grant select, insert, update on table public.listing_reports to authenticated;

-- Reporter: create + read own. Cannot update (no self-service dismissal).
drop policy if exists listing_reports_reporter_insert on public.listing_reports;
create policy listing_reports_reporter_insert
  on public.listing_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and status = 'OPEN');

drop policy if exists listing_reports_reporter_read on public.listing_reports;
create policy listing_reports_reporter_read
  on public.listing_reports for select to authenticated
  using (reporter_id = (select auth.uid()));

-- Owner/agent of the reported listing: read reports about it (so the
-- takedown reason and appeal state are visible to them). Appeal goes
-- through the RPC below, not a direct update.
drop policy if exists listing_reports_owner_read on public.listing_reports;
create policy listing_reports_owner_read
  on public.listing_reports for select to authenticated
  using (exists (
    select 1 from public.properties p
    where p.id = property_id
      and (p.owner_id = (select auth.uid()) or p.agent_id = (select auth.uid()))
  ));

-- Admins: read + decide. No delete policy for anyone via API roles.
drop policy if exists listing_reports_admin_read on public.listing_reports;
create policy listing_reports_admin_read
  on public.listing_reports for select to authenticated
  using (public.is_admin_user());

drop policy if exists listing_reports_admin_update on public.listing_reports;
create policy listing_reports_admin_update
  on public.listing_reports for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- Appeal RPC: owner/agent only, exactly from ACTIONED, reason required.
create or replace function public.appeal_listing_report(p_report_id uuid, p_reason text)
returns public.listing_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.listing_reports;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 10 or char_length(p_reason) > 1000 then
    raise exception 'invalid_reason';
  end if;
  select r.* into v_report
  from public.listing_reports r
  join public.properties p on p.id = r.property_id
  where r.id = p_report_id
    and (p.owner_id = (select auth.uid()) or p.agent_id = (select auth.uid()))
  for update of r;
  if not found then
    raise exception 'report_not_found_or_not_yours';
  end if;
  if v_report.status <> 'ACTIONED' then
    raise exception 'not_appealable';
  end if;
  update public.listing_reports
  set status = 'APPEALED',
      appeal_reason = trim(p_reason),
      appealed_by = (select auth.uid()),
      appealed_at = now(),
      updated_at = now()
  where id = p_report_id
  returning * into v_report;
  return v_report;
end;
$$;

revoke all on function public.appeal_listing_report(uuid, text) from public, anon;
grant execute on function public.appeal_listing_report(uuid, text) to authenticated;

-- Audit triggers: status only in details, never free-text reasons.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create or replace function private.audit_listing_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.admin_audit_log (actor, action, entity, entity_id, details, metadata)
    values (new.reporter_id::text, 'LISTING_REPORTED', 'listing_report', new.id::text,
      jsonb_build_object('status', new.status),
      jsonb_build_object('source', 'listing-moderation', 'property_id', new.property_id::text));
  elsif new.status is distinct from old.status then
    insert into public.admin_audit_log (actor, action, entity, entity_id, details, metadata)
    values (coalesce(new.decided_by, new.appealed_by, new.reporter_id)::text,
      'LISTING_MODERATION_' || new.status, 'listing_report', new.id::text,
      jsonb_build_object('status', new.status, 'previousStatus', old.status),
      jsonb_build_object('source', 'listing-moderation', 'property_id', new.property_id::text));
  end if;
  return new;
end;
$$;

revoke all on function private.audit_listing_report() from public, anon, authenticated;
drop trigger if exists listing_reports_audit on public.listing_reports;
create trigger listing_reports_audit
  after insert or update of status on public.listing_reports
  for each row execute function private.audit_listing_report();

comment on table public.listing_reports is
  'Phase 82: human listing reports + admin takedown/appeal state. No automated detection; every status change is audit-logged by trigger (status only, reasons stay in this row).';

commit;
