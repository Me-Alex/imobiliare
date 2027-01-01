-- Phase 117: duplicate merge execution (admin, dry-run first).
--
-- Queue position: 42nd migration to apply manually, after
-- 20270101080000_mortgage_handoff_consents.sql. Never applied by the app.
--
-- Contract: an admin explicitly merges a duplicate listing INTO a
-- canonical one. Favorites (deduped per user), leads, viewings and
-- offers move; gallery photos union by canonical identity; cover
-- fills only when missing. The duplicate is ARCHIVED with
-- merged_into_id/merged_at/merged_by stamps — never hard-deleted.
-- Deal rooms, price history, daily metrics, listing reports and the
-- virtual tour stay on the archived duplicate (legal/moderation
-- history is not rewritten); the preview counts them.
-- Dry-run returns the exact counts and writes nothing. Re-running the
-- same merge is idempotent (alreadyMerged, no second audit row).
-- Execution writes one admin_audit_log row (DUPLICATE_MERGED, counts
-- only; the free-text reason is stored on the duplicate row, not in
-- the audit viewer). Grace: before this migration the route answers
-- 503 migration_pending and nothing is pretended merged.
-- Idempotent: safe to re-run.

begin;

alter table public.properties
  add column if not exists merged_into_id uuid references public.properties(id) on delete set null,
  add column if not exists merged_at timestamptz,
  add column if not exists merged_by uuid references public.profiles(id) on delete set null,
  add column if not exists merge_reason text
    check (merge_reason is null or char_length(merge_reason) <= 1000);

create index if not exists properties_merged_into_idx
  on public.properties (merged_into_id)
  where merged_into_id is not null;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- Normalize a gallery value (jsonb array, JSON text, or CSV text) to a
-- text array of URLs. gallery_urls has lived as jsonb in practice.
create or replace function private.gallery_url_array(p_value jsonb)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_text text;
  v_parsed jsonb;
begin
  if p_value is null or p_value = 'null'::jsonb then
    return array[]::text[];
  end if;
  if jsonb_typeof(p_value) = 'array' then
    return coalesce(
      (select array_agg(elem) from jsonb_array_elements_text(p_value) as elem
        where elem is not null and trim(elem) <> ''),
      array[]::text[]);
  end if;
  v_text := trim(p_value #>> '{}');
  if v_text = '' then
    return array[]::text[];
  end if;
  begin
    v_parsed := v_text::jsonb;
    if jsonb_typeof(v_parsed) = 'array' then
      return coalesce(
        (select array_agg(elem) from jsonb_array_elements_text(v_parsed) as elem
          where elem is not null and trim(elem) <> ''),
        array[]::text[]);
    end if;
  exception when others then
    null;
  end;
  return coalesce(
    (select array_agg(trim(part)) from unnest(string_to_array(v_text, ',')) as part
      where trim(part) <> ''),
    array[]::text[]);
end;
$$;

revoke all on function private.gallery_url_array(jsonb) from public, anon, authenticated;

-- Canonical photo identity, SQL mirror of canonicalPhotoIdentity()
-- (Phase 62): query/fragment stripped; Supabase public/render/signed
-- variants of one object unify. data: URLs and the placeholder are
-- not identities.
create or replace function private.photo_identity(p_url text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_clean text;
  v_match text[];
begin
  v_clean := trim(coalesce(p_url, ''));
  if v_clean = '' or v_clean like 'data:%' then
    return null;
  end if;
  v_clean := split_part(split_part(v_clean, '?', 1), '#', 1);
  v_match := regexp_match(v_clean,
    '/storage/v1/(?:object/(?:public|sign)|render/image/public)/([^/]+)/(.+)$');
  if v_match is not null then
    return 'storage://' || v_match[1] || '/' || v_match[2];
  end if;
  if v_clean like '%/property-placeholder.svg' then
    return null;
  end if;
  return v_clean;
end;
$$;

revoke all on function private.photo_identity(text) from public, anon, authenticated;

create or replace function public.merge_duplicate_property(
  p_canonical_id uuid,
  p_duplicate_id uuid,
  p_reason text default null,
  p_dry_run boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_canonical public.properties;
  v_duplicate public.properties;
  v_dry_run boolean := coalesce(p_dry_run, true);
  v_reason text := trim(coalesce(p_reason, ''));
  v_favorites_moved integer := 0;
  v_favorites_deduped integer := 0;
  v_leads_moved integer := 0;
  v_viewings_moved integer := 0;
  v_offers_moved integer := 0;
  v_photos_added integer := 0;
  v_cover_filled boolean := false;
  v_deal_rooms_left integer := 0;
  v_reports_left integer := 0;
  v_canonical_gallery text[];
  v_duplicate_gallery text[];
  v_new_gallery text[];
  v_gallery_type text;
  v_count integer;
begin
  if (select auth.uid()) is null or not public.is_admin_user() then
    raise exception 'not_admin';
  end if;
  if p_canonical_id is null or p_duplicate_id is null
     or p_canonical_id = p_duplicate_id then
    raise exception 'same_property';
  end if;
  if not v_dry_run and (char_length(v_reason) < 10 or char_length(v_reason) > 1000) then
    raise exception 'invalid_reason';
  end if;

  -- Lock both rows in id order so concurrent merges cannot deadlock.
  perform 1 from public.properties
    where id in (p_canonical_id, p_duplicate_id)
    order by id for update;
  select * into v_canonical from public.properties where id = p_canonical_id;
  select * into v_duplicate from public.properties where id = p_duplicate_id;
  if v_canonical.id is null or v_duplicate.id is null then
    raise exception 'property_not_found';
  end if;
  if v_canonical.merged_into_id is not null then
    raise exception 'canonical_already_merged';
  end if;
  if v_duplicate.merged_into_id is not null then
    if v_duplicate.merged_into_id = p_canonical_id then
      return jsonb_build_object(
        'dryRun', v_dry_run,
        'alreadyMerged', true,
        'canonicalId', p_canonical_id,
        'duplicateId', p_duplicate_id,
        'duplicatePreviousStatus', v_duplicate.status,
        'counts', jsonb_build_object(
          'favoritesMoved', 0, 'favoritesDeduped', 0, 'leadsMoved', 0,
          'viewingsMoved', 0, 'offersMoved', 0, 'photosAdded', 0,
          'coverFilled', false, 'dealRoomsLeft', 0, 'reportsLeft', 0));
    end if;
    raise exception 'duplicate_already_merged_elsewhere';
  end if;
  if v_canonical.status = 'ARCHIVED' then
    raise exception 'canonical_archived';
  end if;

  -- Counts (identical for dry-run preview and execution).
  select count(*) into v_favorites_deduped
    from public.client_favorites dup
    where dup.property_id = p_duplicate_id
      and exists (select 1 from public.client_favorites keep
        where keep.property_id = p_canonical_id and keep.user_id = dup.user_id);
  select count(*) into v_favorites_moved
    from public.client_favorites
    where property_id = p_duplicate_id;
  v_favorites_moved := v_favorites_moved - v_favorites_deduped;

  select count(*) into v_leads_moved from public.leads
    where property_id = p_duplicate_id;

  select count(*) into v_viewings_moved from public.appointments
    where property_id = p_duplicate_id;
  if to_regclass('public.appointments_v2') is not null then
    execute 'select count(*) from public.appointments_v2 where property_id = $1'
      into v_count using p_duplicate_id;
    v_viewings_moved := v_viewings_moved + coalesce(v_count, 0);
  end if;
  if to_regclass('public.property_offers') is not null then
    execute 'select count(*) from public.property_offers where property_id = $1'
      into v_offers_moved using p_duplicate_id;
  end if;
  if to_regclass('public.deal_rooms') is not null then
    execute 'select count(*) from public.deal_rooms where property_id = $1'
      into v_deal_rooms_left using p_duplicate_id;
  end if;
  if to_regclass('public.listing_reports') is not null then
    execute 'select count(*) from public.listing_reports where property_id = $1'
      into v_reports_left using p_duplicate_id;
  end if;

  v_canonical_gallery := private.gallery_url_array(to_jsonb(v_canonical.gallery_urls));
  v_duplicate_gallery := private.gallery_url_array(to_jsonb(v_duplicate.gallery_urls));
  select coalesce(array_agg(url order by ord), array[]::text[])
    into v_new_gallery
    from (
      select url, ord from unnest(v_canonical_gallery) with ordinality as t(url, ord)
      union all
      select dup.url, 100000 + dup.ord
        from unnest(v_duplicate_gallery) with ordinality as dup(url, ord)
        where private.photo_identity(dup.url) is not null
          and not exists (
            select 1 from unnest(v_canonical_gallery) as keep(url)
            where private.photo_identity(keep.url) = private.photo_identity(dup.url))
          -- first occurrence wins within the duplicate gallery itself
          and dup.ord = (
            select min(other.ord)
              from unnest(v_duplicate_gallery) with ordinality as other(url, ord)
              where private.photo_identity(other.url) = private.photo_identity(dup.url))
    ) merged;
  v_photos_added := coalesce(array_length(v_new_gallery, 1), 0)
    - coalesce(array_length(v_canonical_gallery, 1), 0);
  v_cover_filled := coalesce(trim(v_canonical.cover_image_url), '') = ''
    and coalesce(trim(v_duplicate.cover_image_url), '') <> '';

  if v_dry_run then
    return jsonb_build_object(
      'dryRun', true,
      'alreadyMerged', false,
      'canonicalId', p_canonical_id,
      'duplicateId', p_duplicate_id,
      'duplicatePreviousStatus', v_duplicate.status,
      'counts', jsonb_build_object(
        'favoritesMoved', v_favorites_moved,
        'favoritesDeduped', v_favorites_deduped,
        'leadsMoved', v_leads_moved,
        'viewingsMoved', v_viewings_moved,
        'offersMoved', v_offers_moved,
        'photosAdded', v_photos_added,
        'coverFilled', v_cover_filled,
        'dealRoomsLeft', v_deal_rooms_left,
        'reportsLeft', v_reports_left));
  end if;

  -- Execution. Favorites: drop only the per-user duplicate row (the
  -- user keeps the canonical favorite), move the rest.
  delete from public.client_favorites dup
    where dup.property_id = p_duplicate_id
      and exists (select 1 from public.client_favorites keep
        where keep.property_id = p_canonical_id and keep.user_id = dup.user_id);
  update public.client_favorites set property_id = p_canonical_id
    where property_id = p_duplicate_id;
  update public.leads set property_id = p_canonical_id
    where property_id = p_duplicate_id;
  update public.appointments set property_id = p_canonical_id
    where property_id = p_duplicate_id;
  if to_regclass('public.appointments_v2') is not null then
    execute 'update public.appointments_v2 set property_id = $1 where property_id = $2'
      using p_canonical_id, p_duplicate_id;
  end if;
  if to_regclass('public.property_offers') is not null then
    execute 'update public.property_offers set property_id = $1 where property_id = $2'
      using p_canonical_id, p_duplicate_id;
  end if;

  -- Gallery union, written back in the column's actual type. Blur
  -- placeholders are only kept when they were parallel to the old
  -- canonical gallery and no photo was appended; otherwise they are
  -- cleared rather than misaligned (regenerated on next edit/upload).
  select data_type into v_gallery_type
    from information_schema.columns
    where table_schema = 'public' and table_name = 'properties'
      and column_name = 'gallery_urls';
  if v_photos_added > 0 then
    if v_gallery_type = 'jsonb' then
      update public.properties
        set gallery_urls = to_jsonb(v_new_gallery),
            gallery_blur_urls = null,
            cover_image_url = case when v_cover_filled
              then v_duplicate.cover_image_url else cover_image_url end,
            updated_at = now()
        where id = p_canonical_id;
    elsif v_gallery_type = 'ARRAY' then
      execute 'update public.properties set gallery_urls = $1, '
        || 'cover_image_url = case when $2 then $3 else cover_image_url end, '
        || 'updated_at = now() where id = $4'
        using v_new_gallery, v_cover_filled, v_duplicate.cover_image_url, p_canonical_id;
    else
      update public.properties
        set gallery_urls = to_jsonb(v_new_gallery)::text,
            cover_image_url = case when v_cover_filled
              then v_duplicate.cover_image_url else cover_image_url end,
            updated_at = now()
        where id = p_canonical_id;
    end if;
  elsif v_cover_filled then
    update public.properties
      set cover_image_url = v_duplicate.cover_image_url, updated_at = now()
      where id = p_canonical_id;
  end if;

  -- Archive, never delete.
  update public.properties
    set status = 'ARCHIVED',
        merged_into_id = p_canonical_id,
        merged_at = now(),
        merged_by = (select auth.uid()),
        merge_reason = v_reason,
        updated_at = now()
    where id = p_duplicate_id;

  insert into public.admin_audit_log (actor, action, entity, entity_id, details, metadata)
  values ((select auth.uid())::text, 'DUPLICATE_MERGED', 'property', p_duplicate_id::text,
    jsonb_build_object(
      'status', 'ARCHIVED',
      'previousStatus', v_duplicate.status,
      'favoritesMoved', v_favorites_moved,
      'favoritesDeduped', v_favorites_deduped,
      'leadsMoved', v_leads_moved,
      'viewingsMoved', v_viewings_moved,
      'offersMoved', v_offers_moved,
      'photosAdded', v_photos_added),
    jsonb_build_object(
      'source', 'duplicate-merge',
      'canonical_id', p_canonical_id::text,
      'duplicate_id', p_duplicate_id::text));

  return jsonb_build_object(
    'dryRun', false,
    'alreadyMerged', false,
    'canonicalId', p_canonical_id,
    'duplicateId', p_duplicate_id,
    'duplicatePreviousStatus', v_duplicate.status,
    'counts', jsonb_build_object(
      'favoritesMoved', v_favorites_moved,
      'favoritesDeduped', v_favorites_deduped,
      'leadsMoved', v_leads_moved,
      'viewingsMoved', v_viewings_moved,
      'offersMoved', v_offers_moved,
      'photosAdded', v_photos_added,
      'coverFilled', v_cover_filled,
      'dealRoomsLeft', v_deal_rooms_left,
      'reportsLeft', v_reports_left));
end;
$$;

revoke all on function public.merge_duplicate_property(uuid, uuid, text, boolean)
  from public, anon;
grant execute on function public.merge_duplicate_property(uuid, uuid, text, boolean)
  to authenticated;

comment on function public.merge_duplicate_property(uuid, uuid, text, boolean) is
  'Phase 117: admin-only duplicate merge with dry-run preview; archives the duplicate (never deletes), moves favorites/leads/viewings/offers/photos, audit-logs counts only. Idempotent for the same pair.';

commit;
