-- Phase 5 slice 4: shortlist DB sync.
--
-- 1) Favorite meta (status / private note / price snapshot) as columns on
--    public.client_favorites. The row already exists per (user, property)
--    and its existing RLS already scopes rows to their owner, so meta
--    inherits exactly the right access: only the owner can read or write
--    their note. Notes are private user data — no other policy is added.
-- 2) public.saved_searches: structured catalog filters (jsonb, validated
--    app-side against the catalog parameter set) plus the last-check
--    snapshot (seen ids + prices) so "new since last check" follows the
--    user across devices. RLS: own rows only, for every operation.
--
-- Idempotent: safe to re-run. The app tolerates this migration not being
-- applied yet (browser-local meta/searches keep working and the UI says
-- sync is waiting on activation).

begin;

-- ─── Favorite meta columns ──────────────────────────────────────────────

alter table public.client_favorites
  add column if not exists shortlist_status text not null default 'favorit',
  add column if not exists shortlist_note text not null default '',
  add column if not exists saved_price numeric,
  add column if not exists saved_currency text,
  add column if not exists saved_at timestamptz,
  add column if not exists meta_updated_at timestamptz;

do $$
declare
  constraint_name text;
  constraint_sql text;
begin
  for constraint_name, constraint_sql in
    select * from (values
      ('client_favorites_shortlist_status_check',
       'check (shortlist_status in (''favorit'', ''de-vizitat'', ''vizitat'', ''respins''))'),
      ('client_favorites_shortlist_note_length_check',
       'check (char_length(shortlist_note) <= 1000)'),
      ('client_favorites_saved_price_check',
       'check (saved_price is null or (saved_price > 0 and saved_price <= 100000000))'),
      ('client_favorites_saved_currency_check',
       'check (saved_currency is null or saved_currency in (''EUR'', ''RON''))'),
      ('client_favorites_saved_snapshot_consistency_check',
       'check ((saved_price is null and saved_currency is null and saved_at is null)
               or (saved_price is not null and saved_currency is not null))')
    ) as checks(name, definition)
  loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.client_favorites'::regclass
        and conname = constraint_name
    ) then
      execute format(
        'alter table public.client_favorites add constraint %I %s',
        constraint_name, constraint_sql
      );
    end if;
  end loop;
end $$;

comment on column public.client_favorites.shortlist_note is
  'Private owner note (Phase 5 slice 4). Owner-only via existing client_favorites RLS; never shown to anyone else, never emailed.';
comment on column public.client_favorites.meta_updated_at is
  'Last shortlist-meta edit; drives local-vs-server merge (newer wins). Null = meta never written.';

-- ─── Saved searches ─────────────────────────────────────────────────────

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  -- Structured catalog filters (SavedSearch['filters'] shape), validated
  -- app-side; the check below only bounds size/shape at the DB level.
  filters jsonb not null default '{}'::jsonb,
  last_checked_at timestamptz,
  -- { lastCheckedAt, seenIds, prices } snapshot from the last visit-time
  -- check, so new/drop/removed computation follows the user.
  check_snapshot jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint saved_searches_name_length_check
    check (char_length(name) between 1 and 120),
  constraint saved_searches_filters_object_check
    check (jsonb_typeof(filters) = 'object' and pg_column_size(filters) <= 4096),
  constraint saved_searches_snapshot_object_check
    check (check_snapshot is null
           or (jsonb_typeof(check_snapshot) = 'object'
               and pg_column_size(check_snapshot) <= 65536))
);

create index if not exists saved_searches_user_created_idx
  on public.saved_searches (user_id, created_at desc);

alter table public.saved_searches enable row level security;

revoke all on table public.saved_searches from public, anon, authenticated;
grant select, insert, update, delete on table public.saved_searches to authenticated;
grant select, insert, update, delete on table public.saved_searches to service_role;

-- Own rows only — saved-search criteria are private user data. No anon
-- access, no admin read policy: operations tooling does not need them.
-- (service_role bypasses RLS; the alert runner uses it, when configured,
-- to match saved searches server-side — see docs/alert-delivery.md.)
drop policy if exists saved_searches_own_rows on public.saved_searches;
create policy saved_searches_own_rows
on public.saved_searches for all
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

comment on table public.saved_searches is
  'Saved catalog searches per user (Phase 5 slice 4): structured filters + last-check snapshot. RLS own-rows only.';

commit;
