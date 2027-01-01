-- Phase 115: mortgage lead handoff consent records.
-- Explicit, revocable consent with the exact field scope and a
-- snapshot of only the ticked values. There is NO lender/broker
-- partner and no send path: this table records consent, nothing is
-- transmitted. Own-only RLS (no admin override: income/obligations
-- are the account holder's data). Scope is constrained to known keys.
-- Idempotent: safe to re-run. Pre-apply grace: the calculator shows
-- consent recording as not yet activated and saves nothing.

create table if not exists public.mortgage_handoff_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'granted' check (status in ('granted', 'revoked')),
  scope text[] not null check (
    cardinality(scope) between 1 and 9
    and scope <@ array['name', 'email', 'phone', 'propertyPrice',
      'downPayment', 'loanTermYears', 'monthlyIncome',
      'existingObligations', 'zoneInterest']::text[]
  ),
  payload jsonb not null check (pg_column_size(payload) <= 8192),
  consent_text_version text not null check (char_length(consent_text_version) between 1 and 60),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  check (status <> 'revoked' or revoked_at is not null)
);

create index if not exists mortgage_handoff_consents_user_idx
  on public.mortgage_handoff_consents (user_id, created_at desc);

alter table public.mortgage_handoff_consents enable row level security;

drop policy if exists mortgage_handoff_consents_own on public.mortgage_handoff_consents;
create policy mortgage_handoff_consents_own
  on public.mortgage_handoff_consents for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on table public.mortgage_handoff_consents from anon, authenticated;
grant select, insert, update, delete
  on table public.mortgage_handoff_consents to authenticated;

comment on table public.mortgage_handoff_consents is
  'Mortgage handoff consent records (Phase 115); consent only, no lender partner and nothing is sent.';
