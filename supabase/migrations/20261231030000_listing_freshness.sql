-- Phase 81: listing freshness — explicit "still available" confirmation.
--
-- Queue position: 30th migration to apply manually, after
-- 20261231020000_account_deletion_requests.sql. Never applied by the app.
--
-- Adds properties.last_confirmed_at / last_confirmed_by. NO backfill:
-- existing listings have no recorded confirmation and must not gain a
-- fabricated one; the app labels them from publication/update dates
-- ("neconfirmat recent") until the owner/agent confirms. Writes go
-- through POST /api/properties/freshness (OWNER own / AGENT assigned /
-- ADMIN) using the caller's client, so existing properties RLS update
-- policies remain the second wall. Grace: before this migration the
-- route answers 503 migration_pending and catalog reads retry without
-- the column. Idempotent: safe to re-run.

begin;

alter table public.properties
  add column if not exists last_confirmed_at timestamptz,
  add column if not exists last_confirmed_by uuid references public.profiles(id) on delete set null;

create index if not exists properties_last_confirmed_at_idx
  on public.properties (last_confirmed_at)
  where status = 'PUBLISHED';

comment on column public.properties.last_confirmed_at is
  'Phase 81: when the owner/agent last explicitly confirmed the listing is still available. Null = never confirmed (not backfilled); freshness labels fall back to published/updated dates and say so.';

commit;
