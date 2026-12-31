-- Demo/seed cleanup for the REAL Supabase database — MANUAL, run by hand
-- in the Supabase SQL editor. Never wired into migrations or the app.
-- Runbook: docs/demo-cleanup.md
--
-- Why: public.properties has no is_demo column, so demo rows seeded into
-- the real database look like real listings. Markers below mirror
-- src/lib/demo-detection.ts (admin also surfaces a suspected count).
--
-- Safety: section A is read-only. Section B deletes inside a
-- transaction that ends in ROLLBACK — review the counts, then change
-- ROLLBACK to COMMIT and re-run only when every row is confirmed demo.
-- Take a backup / point-in-time snapshot first.

-- ─── A. Dry run: suspected demo properties ──────────────────────
select
  id,
  slug,
  title,
  status,
  created_at,
  array_remove(array[
    case when slug in (
      'apartament-luxury-dorobanti', 'apartament-modern-primaverii',
      'casa-militari-gradina', 'studio-unirii', 'vila-premium-baneasa',
      'apartament-4-camere-floreasca', 'teren-drumul-taberei',
      'apartament-3-camere-pipera', 'spatiu-comercial-centru'
    ) then 'slug din catalogul demo' end,
    case when lower(coalesce(title, '') || ' ' || coalesce(description, ''))
              like '%demonstrativ%' then 'text marcat demonstrativ' end,
    case when coalesce(cover_image_url, '') like '%images.unsplash.com%'
              or coalesce(gallery_urls::text, '') like '%images.unsplash.com%'
         then 'fotografii Unsplash (stoc)' end,
    case when created_at < '2025-01-01' then 'creat înainte de 2025' end
  ], null) as motive
from public.properties
where slug in (
        'apartament-luxury-dorobanti', 'apartament-modern-primaverii',
        'casa-militari-gradina', 'studio-unirii', 'vila-premium-baneasa',
        'apartament-4-camere-floreasca', 'teren-drumul-taberei',
        'apartament-3-camere-pipera', 'spatiu-comercial-centru'
      )
   or lower(coalesce(title, '') || ' ' || coalesce(description, '')) like '%demonstrativ%'
   or coalesce(cover_image_url, '') like '%images.unsplash.com%'
   or coalesce(gallery_urls::text, '') like '%images.unsplash.com%'
   or created_at < '2025-01-01'
order by created_at;

-- ─── A2. Dry-run counts + delete blockers (read-only, Phase 73) ──
-- Same markers as section A; 'strong' mirrors section B exactly, so
-- the strong count is the blast radius of section B before you run it.
-- Offline equivalent over an exported JSON: bun run report:demo-cleanup
with suspected as (
  select
    id,
    slug,
    (slug in (
        'apartament-luxury-dorobanti', 'apartament-modern-primaverii',
        'casa-militari-gradina', 'studio-unirii', 'vila-premium-baneasa',
        'apartament-4-camere-floreasca', 'teren-drumul-taberei',
        'apartament-3-camere-pipera', 'spatiu-comercial-centru'
      )
     or (lower(coalesce(title, '') || ' ' || coalesce(description, ''))
           like '%demonstrativ%'
         and (coalesce(cover_image_url, '') like '%images.unsplash.com%'
              or coalesce(gallery_urls::text, '') like '%images.unsplash.com%'))
    ) as strong
  from public.properties
  where slug in (
          'apartament-luxury-dorobanti', 'apartament-modern-primaverii',
          'casa-militari-gradina', 'studio-unirii', 'vila-premium-baneasa',
          'apartament-4-camere-floreasca', 'teren-drumul-taberei',
          'apartament-3-camere-pipera', 'spatiu-comercial-centru'
        )
     or lower(coalesce(title, '') || ' ' || coalesce(description, '')) like '%demonstrativ%'
     or coalesce(cover_image_url, '') like '%images.unsplash.com%'
     or coalesce(gallery_urls::text, '') like '%images.unsplash.com%'
     or created_at < '2025-01-01'
)
select
  count(*) filter (where strong) as strong_section_b_would_delete,
  count(*) filter (where not strong) as weak_manual_review_only,
  count(*) as suspected_total
from suspected;

-- Rows that would block or cascade on delete (check before section B):
-- deal_rooms.property_id is ON DELETE RESTRICT, so a demo property with
-- a deal room will refuse deletion — that is a signal to stop and look,
-- not to force it. Expected: zero rows. Any row = stop and investigate.
select dr.property_id, p.slug, count(*) as deal_rooms
from public.deal_rooms dr
join public.properties p on p.id = dr.property_id
where p.slug in (
        'apartament-luxury-dorobanti', 'apartament-modern-primaverii',
        'casa-militari-gradina', 'studio-unirii', 'vila-premium-baneasa',
        'apartament-4-camere-floreasca', 'teren-drumul-taberei',
        'apartament-3-camere-pipera', 'spatiu-comercial-centru'
      )
   or (lower(coalesce(p.title, '') || ' ' || coalesce(p.description, ''))
         like '%demonstrativ%'
       and (coalesce(p.cover_image_url, '') like '%images.unsplash.com%'
            or coalesce(p.gallery_urls::text, '') like '%images.unsplash.com%'))
group by dr.property_id, p.slug;

-- ─── B. Guarded delete (defaults to ROLLBACK) ───────────────────
-- Only the two strongest markers delete automatically: demo-catalogue
-- slug, or demo text + stock photos together. Weaker single markers
-- (old row, Unsplash only) stay for manual review in section A.
begin;

delete from public.properties
where slug in (
        'apartament-luxury-dorobanti', 'apartament-modern-primaverii',
        'casa-militari-gradina', 'studio-unirii', 'vila-premium-baneasa',
        'apartament-4-camere-floreasca', 'teren-drumul-taberei',
        'apartament-3-camere-pipera', 'spatiu-comercial-centru'
      )
   or (
        lower(coalesce(title, '') || ' ' || coalesce(description, '')) like '%demonstrativ%'
        and (coalesce(cover_image_url, '') like '%images.unsplash.com%'
             or coalesce(gallery_urls::text, '') like '%images.unsplash.com%')
      )
returning id, slug, title;

-- Review the returned rows. If — and only if — all are demo, replace
-- the next line with COMMIT; and re-run section B.
rollback;

-- ─── C. Agency legal profile DEMO values ────────────────────────
-- Migration 20260715151207 seeded DEMO-marked legal-profile values.
-- Inspect, then replace with real company data through the admin
-- compliance UI (preferred) — do not invent values here.
select *
from public.agency_legal_profiles
where coalesce(representative_name, '') like '%DEMO%'
   or coalesce(phone, '') like '%DEMO%'
   or coalesce(privacy_notice_version, '') like 'DEMO%';
