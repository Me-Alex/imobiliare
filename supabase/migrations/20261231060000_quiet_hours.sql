-- Phase 96: quiet hours for notification emails.
--
-- Adds public.notification_quiet_hours(email): boolean-only oracle
-- reading profiles.notification_preferences->>'quietHours' = 'true'
-- (opt-in, default off) for cross-user senders whose RLS cannot read
-- the recipient profile (price alerts, viewing requests, deal
-- messages, deal offers). The saved-search sender reads profiles via
-- the service role and needs no RPC; the user-requested digest and
-- transactional emails are exempt by design.
--
-- Idempotent: create or replace with the same signature.
-- Pre-migration grace in the app: a missing function reads as quiet
-- hours off — exactly the previous behaviour, never a silent
-- suppression. No data is written by this migration.
-- Apply AFTER 20261231050000 (33rd in the manual queue).

begin;

create or replace function public.notification_quiet_hours(
  p_email text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select (notification_preferences ->> 'quietHours') = 'true'
      from public.profiles
      where lower(email) = lower(p_email)
      limit 1
    ),
    false
  );
$$;

-- Boolean-only oracle for an exact email the caller already knows
-- (the recipient). No profile data leaves the function.
revoke all on function public.notification_quiet_hours(text) from public;
grant execute on function public.notification_quiet_hours(text)
  to anon, authenticated, service_role;

commit;
