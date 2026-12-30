-- Phase 37: notification preference matrix enforcement.
--
-- Extends public.notification_opted_out(email, key) (20261229040000)
-- whitelist from ('newProperties', 'priceAlerts', 'viewingUpdates')
-- to every key a cross-user sender actually checks through the RPC:
--   dealMessages, dealOffers          (new category toggles)
--   priceAlertsEmail, newPropertiesEmail, viewingUpdatesEmail,
--   dealMessagesEmail, dealOffersEmail (email column of the matrix)
-- savedSearchAlerts(+Email) is NOT checked through this RPC (the
-- saved-search runner reads profiles via the service role, including
-- the legacy newProperties fallback) and weeklyDigest is read from
-- the caller's own row, so neither is whitelisted here.
--
-- Idempotent: create or replace with the same signature/body shape.
-- Pre-migration grace in the app: keys outside the old whitelist
-- return no row, the app reads that as "not opted out" — deal
-- categories keep notifying exactly as before until this is applied.
-- Apply AFTER 20261230020000 (17th in the manual queue).

begin;

create or replace function public.notification_opted_out(
  p_email text,
  p_key text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select (notification_preferences ->> p_key) = 'false'
      from public.profiles
      where lower(email) = lower(p_email)
      limit 1
    ),
    false
  )
  where p_key in (
    'newProperties', 'priceAlerts', 'viewingUpdates',
    'dealMessages', 'dealOffers',
    'newPropertiesEmail', 'priceAlertsEmail', 'viewingUpdatesEmail',
    'dealMessagesEmail', 'dealOffersEmail'
  );
$$;

-- Boolean-only oracle for an exact email+key the caller already knows
-- (the recipient). No profile data leaves the function.
revoke all on function public.notification_opted_out(text, text) from public;
grant execute on function public.notification_opted_out(text, text)
  to anon, authenticated, service_role;

commit;
