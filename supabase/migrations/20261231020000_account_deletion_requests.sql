-- Phase 69: account deletion REQUESTS (GDPR export/deletion flow).
--
-- Queue position: 29th migration to apply manually, after
-- 20261231010000_lead_routing_rules.sql. Apply strictly in timestamp
-- order; the audit trigger below writes into public.admin_audit_log,
-- which exists by then (20261230050000_admin_audit_log_viewer.sql,
-- or the legacy table it documents). Never applied by the app itself.
--
-- What this is: a request record only. Nothing here deletes an
-- account or any data; an admin reviews each request manually
-- (retention obligations / legal holds may delay or limit erasure)
-- and records the outcome by updating status. The app's POST route
-- inserts one PENDING row for the authenticated user; a partial
-- unique index keeps at most one open request per account.
--
-- Grace: before this migration the routes answer 503
-- migration_pending and state that no request was saved; the data
-- export lists the deletionRequests section as unavailable.
-- Idempotent: safe to re-run.

begin;

create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- Snapshot of the account email at request time, so the review can
  -- still contact the person if the profile row changes later.
  email text check (email is null or char_length(email) <= 320),
  reason text check (reason is null or char_length(reason) <= 1000),
  status text not null default 'PENDING'
    check (status in ('PENDING', 'IN_REVIEW', 'COMPLETED', 'REJECTED')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_note text check (review_note is null or char_length(review_note) <= 1000)
);

create index if not exists account_deletion_requests_user_idx
  on public.account_deletion_requests (user_id, requested_at desc);
create index if not exists account_deletion_requests_status_idx
  on public.account_deletion_requests (status, requested_at desc);
-- At most one open request per account.
create unique index if not exists account_deletion_requests_one_open_idx
  on public.account_deletion_requests (user_id)
  where status in ('PENDING', 'IN_REVIEW');

alter table public.account_deletion_requests enable row level security;

revoke all on table public.account_deletion_requests from anon, authenticated;
grant select, insert on table public.account_deletion_requests to authenticated;
grant update on table public.account_deletion_requests to authenticated;

-- Own requests: read + create only. Users cannot update or delete a
-- request (no update/delete policy for non-admins), so the record of
-- having asked cannot be quietly rewritten.
drop policy if exists account_deletion_requests_own_read on public.account_deletion_requests;
create policy account_deletion_requests_own_read
  on public.account_deletion_requests for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists account_deletion_requests_own_insert on public.account_deletion_requests;
create policy account_deletion_requests_own_insert
  on public.account_deletion_requests for insert
  to authenticated
  with check (user_id = (select auth.uid()) and status = 'PENDING');

-- Admins review: read all, update status/review fields. Still no
-- delete policy for anyone via the API roles.
drop policy if exists account_deletion_requests_admin_read on public.account_deletion_requests;
create policy account_deletion_requests_admin_read
  on public.account_deletion_requests for select
  to authenticated
  using (public.is_admin_user());

drop policy if exists account_deletion_requests_admin_update on public.account_deletion_requests;
create policy account_deletion_requests_admin_update
  on public.account_deletion_requests for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- Audit: every request is logged into admin_audit_log by trigger, so
-- the audit entry cannot be skipped by the client. Only the status
-- is recorded in details; the free-text reason stays in the request
-- row (admin-readable) and out of the audit viewer.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create or replace function private.audit_account_deletion_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_audit_log (actor, action, entity, entity_id, details, metadata)
  values (
    coalesce(new.email, new.user_id::text),
    'ACCOUNT_DELETION_REQUESTED',
    'account_deletion_request',
    new.id::text,
    jsonb_build_object('status', new.status),
    jsonb_build_object('source', 'account-deletion-request')
  );
  return new;
end;
$$;

revoke all on function private.audit_account_deletion_request() from public, anon, authenticated;

drop trigger if exists account_deletion_requests_audit on public.account_deletion_requests;
create trigger account_deletion_requests_audit
  after insert on public.account_deletion_requests
  for each row execute function private.audit_account_deletion_request();

comment on table public.account_deletion_requests is
  'Phase 69: GDPR account-deletion requests. Request record only — inserting a row deletes nothing; manual admin review decides, retention/legal holds may apply. One open (PENDING/IN_REVIEW) request per user; inserts are audit-logged to admin_audit_log by trigger.';

commit;
