-- Phase 38: account locale for alert/digest copy.
--
-- The locale preference lives in the existing
-- public.profiles.display_preferences jsonb under key 'locale'
-- ('ro' | 'en', absent = 'ro'); no new column is needed. Saved-search
-- and digest senders read it directly (service role / own row under
-- RLS). The price-alert sender is cross-user without a service role,
-- so it needs this security-definer lookup, mirroring
-- notification_opted_out (20261229040000 / 20261230030000).
--
-- Returns only 'en' or 'ro': an explicit stored 'en' opts into
-- English, everything else (absent, malformed, unknown profile) is
-- Romanian — the previous behaviour.
--
-- Idempotent: create or replace. Pre-migration grace in the app: a
-- missing RPC means Romanian, so price-alert copy stays Romanian
-- until this is applied; saved-search/digest English works without it.
-- Apply AFTER 20261230030000 (18th in the manual queue).

begin;

create or replace function public.notification_locale(
  p_email text
)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when (
      select display_preferences ->> 'locale'
      from public.profiles
      where lower(email) = lower(p_email)
      limit 1
    ) = 'en' then 'en'
    else 'ro'
  end;
$$;

-- Locale-only oracle for an exact email the caller already knows
-- (the recipient). No profile data leaves the function.
revoke all on function public.notification_locale(text) from public;
grant execute on function public.notification_locale(text)
  to anon, authenticated, service_role;

commit;
