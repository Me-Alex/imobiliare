-- Phase 104: listing publish gate at the database boundary.
--
-- The app-side gate (src/lib/publish-gate.ts) blocks incomplete
-- listings in the create flow and the admin status flip, but the
-- create flow inserts directly through PostgREST, so only the
-- database can make the core blockers unavoidable for every writer.
--
-- Scope, deliberately: core + price + photo blockers only. Declared
-- trust columns arrive with queued migration #1
-- (20261228120000_property_trust_fields.sql); referencing them here
-- would break publishing on an install where this file was applied
-- out of order, so trust completeness stays an app-side warning.
--
-- Fires only on the transition INTO 'PUBLISHED' (insert as
-- published, or update from another status). Editing an already
-- published legacy row is not retroactively blocked; unpublishing
-- and re-publishing re-checks. Idempotent: re-running is safe.
-- Nothing is backfilled or invented: incomplete rows simply cannot
-- become public until a human completes them.

create or replace function public.enforce_listing_publish_gate()
returns trigger
language plpgsql
as $$
declare
  gallery jsonb := to_jsonb(new.gallery_urls);
  photo_count integer := 0;
  reasons text[] := array[]::text[];
begin
  if new.status is distinct from 'PUBLISHED' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'PUBLISHED' then
    return new;
  end if;

  if new.title is null or length(trim(new.title)) < 10 then
    reasons := array_append(reasons, 'titlul lipsește sau este prea scurt');
  end if;
  if new.description is null or length(trim(new.description)) < 40 then
    reasons := array_append(reasons, 'descrierea lipsește sau este prea scurtă');
  end if;
  if new.price is null or new.price <= 0 then
    reasons := array_append(reasons, 'prețul lipsește sau nu este pozitiv');
  end if;
  if new.currency is null or upper(trim(new.currency)) not in ('EUR', 'RON') then
    reasons := array_append(reasons, 'moneda lipsește sau nu este EUR/RON');
  end if;
  if new.area_sqm is null or new.area_sqm <= 0 then
    reasons := array_append(reasons, 'suprafața lipsește sau nu este pozitivă');
  end if;
  if new.zone is null or length(trim(new.zone)) = 0
     or new.address is null or length(trim(new.address)) = 0 then
    reasons := array_append(reasons, 'zona sau adresa lipsește');
  end if;

  -- gallery_urls has lived as jsonb in practice; accept array/text
  -- shapes defensively instead of assuming one storage type.
  if jsonb_typeof(gallery) = 'array' then
    select count(*) into photo_count
    from jsonb_array_elements_text(gallery) as entry
    where length(trim(entry)) > 0;
  elsif jsonb_typeof(gallery) = 'string' and length(trim(gallery #>> '{}')) > 2 then
    photo_count := 1;
  end if;
  if photo_count = 0 and new.cover_image_url is not null
     and length(trim(new.cover_image_url)) > 0 then
    photo_count := 1;
  end if;
  if photo_count = 0 then
    reasons := array_append(reasons, 'anunțul nu are nicio fotografie');
  end if;

  if array_length(reasons, 1) is not null then
    raise exception 'Publicarea este blocată: %', array_to_string(reasons, '; ')
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists properties_publish_gate on public.properties;
create trigger properties_publish_gate
  before insert or update of status on public.properties
  for each row
  execute function public.enforce_listing_publish_gate();
