-- Phase 52: saved-search folders/tags organization.
--
-- One optional folder name (<= 40 chars) and up to 8 tags (each
-- <= 24 chars) per saved search, mirroring the client limits in
-- src/lib/saved-searches.ts. Organization is private user data like
-- the criteria themselves: it never enters share links, notification
-- or email bodies, or logs. Existing rows get no folder and no tags,
-- exactly how they behaved before.
--
-- This is the 24th migration in the apply queue: apply after
-- 20261230090000_agent_api_keys_webhooks.sql, in timestamp order with
-- the rest (it also needs 20261228140000_shortlist_sync.sql, which
-- created public.saved_searches). Idempotent: safe to re-run.
--
-- Pre-migration grace: the client selects folder/tags first and, on a
-- missing-column error, retries with the Phase 23 column list, then
-- the legacy list — searches keep syncing exactly as before, folders
-- and tags stay in the owner's browser (carried across the merge),
-- and the UI labels organization as not yet synced to the account.
-- No RLS change: the existing own-rows policy already covers the new
-- columns.

begin;

create schema if not exists private;

-- CHECK constraints cannot contain subqueries, so per-tag validation
-- lives in this immutable helper (private schema: not exposed as RPC).
create or replace function private.saved_search_tags_valid(tags text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_length(tags, 1), 0) <= 8
    and not exists (
      select 1 from unnest(tags) as tag
      where char_length(btrim(tag)) not between 1 and 24
    );
$$;

alter table public.saved_searches
  add column if not exists folder text,
  add column if not exists tags text[] not null default '{}';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.saved_searches'::regclass
      and conname = 'saved_searches_folder_length_check'
  ) then
    alter table public.saved_searches
      add constraint saved_searches_folder_length_check
      check (folder is null or (char_length(btrim(folder)) between 1 and 40));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.saved_searches'::regclass
      and conname = 'saved_searches_tags_check'
  ) then
    alter table public.saved_searches
      add constraint saved_searches_tags_check
      check (private.saved_search_tags_valid(tags));
  end if;
end $$;

comment on column public.saved_searches.folder is
  'Phase 52 optional folder name (<=40 chars) organizing the owner''s saved searches. Private: never shared, emailed or logged.';
comment on column public.saved_searches.tags is
  'Phase 52 tags (max 8, each <=24 chars) organizing the owner''s saved searches. Private: never shared, emailed or logged.';

commit;
