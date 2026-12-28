-- Phase 5 slice 2: price-history recording for public.properties.
--
-- Every price change is recorded exactly once by a database trigger, so
-- all write paths are covered without app-side bookkeeping: listing
-- creation (source 'initial'), owner/agent edits ('update'), admin edits
-- ('admin'), and service/import writes without an end-user JWT ('import').
-- The app only reads this table; clients get no write grants at all.
--
-- Honesty: recording starts when this migration is applied. Existing
-- listings receive one 'initial' baseline row carrying their current
-- price, dated at the listing's created_at. That baseline is NOT a claim
-- that the price never changed before recording began — earlier changes
-- are simply unknown, and the UI says so.
--
-- Idempotent: safe to re-run. The app tolerates this migration not being
-- applied yet (history reads fall back to "Indisponibil").

begin;

create table if not exists public.property_price_history (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null
    references public.properties(id) on delete cascade,
  -- Null only on the initial baseline row.
  old_price numeric,
  new_price numeric not null,
  -- Currency of new_price; old_currency is set only when the price change
  -- also switched currency, so a percent is never stated across currencies.
  currency text not null default 'EUR',
  old_currency text,
  changed_at timestamptz not null default now(),
  -- auth.uid() of the actor when there is one. Deliberately no foreign
  -- key: a missing profile row must never block a legitimate price update
  -- inside the trigger.
  changed_by uuid,
  source text not null default 'update',
  constraint property_price_history_source_check
    check (source in ('initial', 'update', 'admin', 'import')),
  constraint property_price_history_new_price_check
    check (new_price >= 0),
  constraint property_price_history_old_price_check
    check (old_price is null or old_price >= 0),
  constraint property_price_history_initial_check
    check ((source = 'initial') = (old_price is null))
);

-- Detail read + catalog summary: newest changes per listing.
create index if not exists property_price_history_property_changed_idx
  on public.property_price_history (property_id, changed_at desc);

-- Recent cuts across listings (workbench / catalog windows).
create index if not exists property_price_history_changed_idx
  on public.property_price_history (changed_at desc);

-- Exactly one baseline per listing, enforced even under concurrent writes.
create unique index if not exists property_price_history_initial_unique_idx
  on public.property_price_history (property_id)
  where source = 'initial';

alter table public.property_price_history enable row level security;

-- Read-only for clients. Writes happen through the trigger below (which
-- runs as its owner and bypasses RLS) or trusted service operations.
revoke all on table public.property_price_history from public, anon, authenticated;
grant select on table public.property_price_history to anon, authenticated;
grant select, insert, update, delete on table public.property_price_history to service_role;

-- Public read mirrors properties: published listings only for anon.
-- (is_admin_user()/current_account_role() are not executable by anon,
-- so the policies are split by role like the properties ones.)
drop policy if exists property_price_history_public_read_published
  on public.property_price_history;
create policy property_price_history_public_read_published
on public.property_price_history for select
to anon
using (
  exists (
    select 1 from public.properties p
    where p.id = property_id and p.status = 'PUBLISHED'
  )
);

-- Signed-in: published listings, plus own/assigned listings (so the
-- owner/agent workbench can note recent cuts on unpublished stock too),
-- plus admins. No insert/update/delete policies exist for clients.
drop policy if exists property_price_history_authenticated_read
  on public.property_price_history;
create policy property_price_history_authenticated_read
on public.property_price_history for select
to authenticated
using (
  public.is_admin_user()
  or exists (
    select 1 from public.properties p
    where p.id = property_id
      and (
        p.status = 'PUBLISHED'
        or (public.current_account_role() = 'OWNER' and p.owner_id = (select auth.uid()))
        or (public.current_account_role() = 'AGENT' and p.agent_id = (select auth.uid()))
      )
  )
);

create or replace function public.record_property_price_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  change_source text;
begin
  if tg_op = 'INSERT' then
    insert into public.property_price_history (
      property_id, old_price, new_price, currency, old_currency,
      changed_at, changed_by, source
    ) values (
      new.id, null, new.price, coalesce(new.currency, 'EUR'), null,
      coalesce(new.created_at, now()), actor, 'initial'
    )
    on conflict (property_id) where source = 'initial' do nothing;
    return new;
  end if;

  -- Record only when the price actually changes. A currency-only edit is
  -- not a price change; when both change together, old_currency keeps the
  -- record honest (no cross-currency percent is ever derived from it).
  if new.price is distinct from old.price then
    if actor is null then
      -- Trusted service / import writes carry no end-user JWT.
      change_source := 'import';
    elsif public.is_admin_user() then
      change_source := 'admin';
    else
      change_source := 'update';
    end if;

    insert into public.property_price_history (
      property_id, old_price, new_price, currency, old_currency,
      changed_at, changed_by, source
    ) values (
      new.id, old.price, new.price, coalesce(new.currency, 'EUR'),
      case when new.currency is distinct from old.currency
        then coalesce(old.currency, 'EUR') end,
      now(), actor, change_source
    );
  end if;

  return new;
end;
$$;

revoke all on function public.record_property_price_change() from public, anon, authenticated;

drop trigger if exists record_property_price_change on public.properties;
create trigger record_property_price_change
  after insert or update of price, currency on public.properties
  for each row
  execute function public.record_property_price_change();

-- Baseline for listings that predate recording: current price, dated at
-- the listing's created_at, labelled 'initial'. The not-exists guard plus
-- the partial unique index make re-runs no-ops, and listings created
-- after this migration already have their baseline from the trigger.
insert into public.property_price_history (
  property_id, old_price, new_price, currency, old_currency,
  changed_at, changed_by, source
)
select
  p.id, null, p.price, coalesce(p.currency, 'EUR'), null,
  coalesce(p.created_at, now()), null, 'initial'
from public.properties p
where not exists (
  select 1 from public.property_price_history h
  where h.property_id = p.id
)
on conflict (property_id) where source = 'initial' do nothing;

comment on table public.property_price_history is
  'Recorded listing price changes, written only by the record_property_price_change trigger on public.properties (Phase 5 slice 2). Recording starts at migration 20261228130000; the initial row is a baseline, not proof the price never changed earlier.';
comment on column public.property_price_history.source is
  'initial = baseline at listing creation / migration backfill; update = owner/agent edit; admin = admin edit; import = service write without a user JWT.';
comment on column public.property_price_history.changed_by is
  'auth.uid() of the actor when known; no FK on purpose so history recording can never block a price update.';

commit;
