-- Phase 7 slices 8+9: blur placeholder persistence + notification
-- preference enforcement.
--
-- 1. properties.gallery_blur_urls (jsonb, parallel to gallery_urls,
--    nullable entries). The uploader generates a real 16px blur data
--    URL per processed upload; until now it lived only in session
--    state. Remote-URL photos have null entries — no placeholder is
--    invented for a photo we did not process.
--
-- 2. public.notification_opted_out(email, key) — security-definer
--    check so server-side senders (alert runner, viewing fan-out) can
--    honour the profile toggles without reading profiles across users
--    (RLS is own/admin only). Returns only a boolean for an exact
--    email+key pair; unknown keys and unknown emails return false
--    (opted in), matching the app default. The profile toggles were
--    previously saved but read by no sender.
--
-- Idempotent: safe to re-run. Pre-migration grace in the app: reads
-- and writes retry without gallery_blur_urls, and the opt-out check
-- degrades to previous delivery behaviour. Apply AFTER
-- 20261229030000 (9th in the manual queue).

begin;

alter table public.properties
  add column if not exists gallery_blur_urls jsonb;

comment on column public.properties.gallery_blur_urls is
  'Parallel to gallery_urls: small blur placeholder data URLs generated at upload, null where none.';

-- Shape guard: must be a JSON array when present. Length alignment
-- with gallery_urls is enforced app-side (sanitizeBlurUrls); a hard
-- DB length check would break legitimate partial updates.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'properties_gallery_blur_urls_is_array'
  ) then
    alter table public.properties
      add constraint properties_gallery_blur_urls_is_array
      check (gallery_blur_urls is null or jsonb_typeof(gallery_blur_urls) = 'array');
  end if;
end $$;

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
  where p_key in ('newProperties', 'priceAlerts', 'viewingUpdates');
$$;

-- Boolean-only oracle for an exact email+key the caller already knows
-- (the recipient). No profile data leaves the function.
revoke all on function public.notification_opted_out(text, text) from public;
grant execute on function public.notification_opted_out(text, text)
  to anon, authenticated, service_role;

commit;
