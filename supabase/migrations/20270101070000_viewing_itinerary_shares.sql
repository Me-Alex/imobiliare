-- Phase 114: tenant viewing itinerary shares.
-- A read-only snapshot of the tenant's own viewing day plan behind a
-- hash-stored bearer token, with expiry and revoke. The snapshot is
-- built in the app from a type with no phone/email/notes fields, so
-- agent contact details cannot be stored here. Own-only RLS; the
-- public RPC returns the snapshot only while unrevoked and unexpired,
-- and every inactive case returns no row (no probing oracle).
-- Idempotent: safe to re-run. Pre-apply grace: the planner shows the
-- share as not yet activated and saves nothing.

create table if not exists public.viewing_itinerary_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  snapshot jsonb not null check (pg_column_size(snapshot) <= 32768),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists viewing_itinerary_shares_token_hash_unique
  on public.viewing_itinerary_shares (token_hash);

create index if not exists viewing_itinerary_shares_owner_idx
  on public.viewing_itinerary_shares (owner_id, created_at desc);

alter table public.viewing_itinerary_shares enable row level security;

drop policy if exists viewing_itinerary_shares_own on public.viewing_itinerary_shares;
create policy viewing_itinerary_shares_own
  on public.viewing_itinerary_shares for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

revoke all on table public.viewing_itinerary_shares from anon, authenticated;
grant select, insert, update, delete
  on table public.viewing_itinerary_shares to authenticated;

create or replace function public.shared_viewing_itinerary(p_token_hash text)
returns table (
  snapshot jsonb,
  created_at timestamptz,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.snapshot, s.created_at, s.expires_at
  from public.viewing_itinerary_shares s
  join public.profiles p on p.id = s.owner_id
  where p_token_hash ~ '^[0-9a-f]{64}$'
    and s.token_hash = p_token_hash
    and s.revoked_at is null
    and s.expires_at > now()
    and coalesce(p.is_active, true)
  limit 1;
$$;

revoke all on function public.shared_viewing_itinerary(text) from public;
grant execute on function public.shared_viewing_itinerary(text)
  to anon, authenticated;

comment on table public.viewing_itinerary_shares is
  'Tenant viewing itinerary share snapshots (Phase 114); hash-stored token, expiry + revoke, no agent contact data by construction.';
