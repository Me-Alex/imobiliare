-- Phase 45: landlord rent ledger (manual entries only).
-- Idempotent; apply manually in timestamp order (21st queued migration).
-- Code grace: until this is applied the table is absent and the ledger
-- panel shows an honest not-activated state; nothing is saved locally
-- or faked pre-migration.
--
-- Honesty model:
-- - Every row is typed in by the landlord. There is no payment
--   processing, no bank connection and no verification column:
--   received_amount means "the landlord recorded receiving it", never
--   "payment confirmed". No column can claim otherwise.
-- - No reminder/scheduler columns exist: the due list is computed when
--   the page opens; reminders are a landlord-imported .ics copy and a
--   copyable text the landlord sends themselves.
-- - Own-only RLS, deliberately WITHOUT the admin override profiles
--   has: a rent ledger (tenant labels, amounts, notes) is the
--   landlord's private bookkeeping.
-- - property_id is nullable with ON DELETE SET NULL and property_label
--   is a required snapshot, so archiving/deleting a listing never
--   erases ledger history and off-platform properties can be recorded.

begin;

create table if not exists public.rent_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid references public.properties(id) on delete set null,
  property_label text not null,
  tenant_label text,
  kind text not null,
  amount numeric not null,
  currency text not null default 'EUR',
  entry_date date not null,
  period_month text,
  received_amount numeric,
  received_date date,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Re-runnable on a partially-created table from an interrupted apply.
alter table public.rent_ledger_entries
  add column if not exists owner_id uuid references public.profiles(id) on delete cascade,
  add column if not exists property_id uuid references public.properties(id) on delete set null,
  add column if not exists property_label text,
  add column if not exists tenant_label text,
  add column if not exists kind text,
  add column if not exists amount numeric,
  add column if not exists currency text not null default 'EUR',
  add column if not exists entry_date date,
  add column if not exists period_month text,
  add column if not exists received_amount numeric,
  add column if not exists received_date date,
  add column if not exists note text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

do $$
declare
  constraint_name text;
  constraint_def text;
begin
  for constraint_name, constraint_def in
    select * from (values
      ('rent_ledger_kind_check',
       'check (kind in (''rent'', ''expense'', ''deposit_received'', '
       || '''deposit_returned'', ''other_income''))'),
      ('rent_ledger_amount_range',
       'check (amount > 0 and amount <= 1000000)'),
      ('rent_ledger_currency_check',
       'check (currency in (''EUR'', ''RON''))'),
      ('rent_ledger_property_label_length',
       'check (char_length(trim(property_label)) between 1 and 160)'),
      ('rent_ledger_tenant_label_length',
       'check (tenant_label is null or char_length(tenant_label) <= 120)'),
      ('rent_ledger_note_length',
       'check (note is null or char_length(note) <= 500)'),
      ('rent_ledger_entry_date_range',
       'check (entry_date between date ''2000-01-01'' and date ''2100-12-31'')'),
      ('rent_ledger_period_month_format',
       'check (period_month is null or period_month ~ ''^[0-9]{4}-(0[1-9]|1[0-2])$'')'),
      ('rent_ledger_received_amount_range',
       'check (received_amount is null '
       || 'or (received_amount >= 0 and received_amount <= 1000000))'),
      -- Received bookkeeping exists only on rent rows; an expense can
      -- never carry a "received" figure that reads as a payment state.
      ('rent_ledger_received_rent_only',
       'check (kind = ''rent'' '
       || 'or (received_amount is null and received_date is null '
       || 'and period_month is null))'),
      ('rent_ledger_received_date_range',
       'check (received_date is null '
       || 'or received_date between date ''2000-01-01'' and date ''2100-12-31'')')
    ) as checks(name, definition)
  loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.rent_ledger_entries'::regclass
        and conname = constraint_name
    ) then
      execute format(
        'alter table public.rent_ledger_entries add constraint %I %s',
        constraint_name, constraint_def
      );
    end if;
  end loop;
end $$;

create index if not exists rent_ledger_entries_owner_date_idx
  on public.rent_ledger_entries (owner_id, entry_date desc);
create index if not exists rent_ledger_entries_property_idx
  on public.rent_ledger_entries (property_id)
  where property_id is not null;

alter table public.rent_ledger_entries enable row level security;

drop policy if exists rent_ledger_entries_own on public.rent_ledger_entries;
create policy rent_ledger_entries_own
on public.rent_ledger_entries for all
to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

revoke all on table public.rent_ledger_entries from anon, authenticated;
grant select, insert, update, delete
  on table public.rent_ledger_entries to authenticated;

comment on table public.rent_ledger_entries is
  'Landlord rent ledger (Phase 45). Manual entries only: no payment processing, no bank verification, no reminder scheduler. Own-only RLS (no admin override).';
comment on column public.rent_ledger_entries.received_amount is
  'Amount the landlord manually recorded as received. Never a confirmed payment.';
comment on column public.rent_ledger_entries.property_label is
  'Snapshot label kept even if the linked listing is archived or deleted.';

commit;
