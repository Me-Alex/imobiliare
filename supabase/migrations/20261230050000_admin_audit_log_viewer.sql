-- Phase 39: admin audit log viewer support.
--
-- public.admin_audit_log predates the migration history: it is written
-- (best-effort) and read by src/app/api/admin/dashboard/route.ts and
-- read by src/app/api/admin/audit-log/route.ts, but no migration ever
-- created it, so a fresh database cannot reproduce it and the viewer
-- has no guaranteed indexes/RLS to rely on.
--
-- Idempotent and non-destructive:
-- - CREATE TABLE IF NOT EXISTS with the columns the writer/reader use.
--   If the legacy table already exists this is a no-op; column types
--   below describe fresh installs only (entity_id is text because the
--   writer stores UUIDs, legacy D1 ids and setting keys in it).
-- - Indexes IF NOT EXISTS for the viewer's order/filter columns.
-- - RLS enabled; admin-only SELECT/INSERT policies created only when
--   no policy with that name exists. Existing policies are NOT dropped
--   or replaced, so a live table with its own policies keeps them.
-- - Grants mirror 20260718110000_secure_admin_operations.sql.
--
-- Grace: the viewer works without this migration when the legacy table
-- already exists; when the table is absent it returns 503 naming this
-- file instead of an empty (fake) log.

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor text,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object'),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_at_idx
  on public.admin_audit_log (created_at desc, id desc);
create index if not exists admin_audit_log_action_idx
  on public.admin_audit_log (action);
create index if not exists admin_audit_log_actor_idx
  on public.admin_audit_log (actor);

alter table public.admin_audit_log enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policy
    where polrelid = 'public.admin_audit_log'::regclass
      and polname = 'admin_audit_log_admin_read'
  ) then
    create policy admin_audit_log_admin_read
      on public.admin_audit_log for select
      to authenticated
      using (public.is_admin_user());
  end if;

  if not exists (
    select 1 from pg_policy
    where polrelid = 'public.admin_audit_log'::regclass
      and polname = 'admin_audit_log_admin_insert'
  ) then
    create policy admin_audit_log_admin_insert
      on public.admin_audit_log for insert
      to authenticated
      with check (public.is_admin_user());
  end if;
end $$;

-- No update/delete policies: the log stays append-only for API roles.
revoke all on table public.admin_audit_log from anon, authenticated;
grant select, insert on table public.admin_audit_log to authenticated;

comment on table public.admin_audit_log is
  'Append-only admin action log. Written best-effort by the admin dashboard PATCH handler; read by the Phase 39 audit viewer. Actor is the admin email; details may contain free-text notes that the viewer does not expose.';
