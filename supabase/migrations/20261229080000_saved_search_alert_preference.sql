-- Phase 23: per-saved-search alert preference.
--
-- Two values only, because only two alert mechanisms exist:
--   'runner'     — included whenever the alert runner is invoked (by an
--                  external scheduler or an admin; no built-in cadence,
--                  so no daily/weekly promise is stored or shown);
--   'visit-only' — the runner skips it; new matches and price drops are
--                  computed only when the owner visits the saved
--                  searches page.
-- Existing rows default to 'runner', which is exactly the behaviour
-- they had before this column existed.
--
-- This is the 13th migration in the apply queue: apply after
-- 20261229070000_rental_trust_fields.sql, in timestamp order with the
-- rest (it also needs 20261228140000_shortlist_sync.sql, which created
-- public.saved_searches). Idempotent: safe to re-run.
--
-- Pre-migration grace: the client and the runner select
-- alert_preference first and, on a missing-column error, retry with the
-- legacy column list — searches keep syncing and matching exactly as
-- before, preferences stay in the owner's browser, and both the UI and
-- the runner report label the preference as not yet enforced. No RLS
-- change: the existing own-rows policy already covers the new column,
-- and criteria/preferences remain private (never shared; the Phase 23
-- share link carries catalog filters only).

begin;

alter table public.saved_searches
  add column if not exists alert_preference text not null default 'runner';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.saved_searches'::regclass
      and conname = 'saved_searches_alert_preference_check'
  ) then
    alter table public.saved_searches
      add constraint saved_searches_alert_preference_check
      check (alert_preference in ('runner', 'visit-only'));
  end if;
end $$;

comment on column public.saved_searches.alert_preference is
  'Phase 23 alert mode: runner (matched when the externally scheduled alert runner runs; no cadence promised) or visit-only (runner skips it, owner checks manually). Default runner preserves pre-Phase-23 behaviour.';

commit;
