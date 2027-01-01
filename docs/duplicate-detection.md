# Duplicate detection depth (Phase 62)

Admin-only, advisory. Extends the Phase 17 data-quality queues
(`src/lib/data-quality.ts`, panel section „Calitatea datelor") with
honest photo fingerprints, clusters, and merge *suggestions*.
Nothing is merged, moved, unpublished, or deleted automatically.

## What the fingerprint is — and is not

Photo bytes are not accessible to the duplicate scan. The admin
dashboard loads, per listing, photo URLs (`cover_image_url`,
`gallery_urls`) and — since Phase 62 — exact fingerprints of the
stored 16px blur placeholders (`gallery_blur_urls`, generated from
the actual pixels at upload in Phase 7 slice 9). The dashboard route
hashes the placeholders server-side (FNV-1a 64-bit) and strips the
raw data URLs from the payload; only fingerprints reach the browser.
Pre-migration (blur column absent) the route retries without it and
the fingerprint is URL-only, labelled by coverage counts.

Two real, computed fingerprints per listing (`src/lib/duplicate-depth.ts`):

1. **Canonical photo-identity set** — URL origin+path, query/fragment
   stripped, path case preserved, and Supabase Storage
   public/render/signed variants of the same object unified to
   `storage://<bucket>/<path>` (previously those variants did not
   match each other; the old lowercasing could also conflate distinct
   case-sensitive objects). Gallery fingerprint = hash of the sorted
   identity set, so order does not matter.
2. **Exact blur-placeholder hashes** where stored — pixel-derived
   evidence, but exact-match only.

It is **not a perceptual hash**. The same photo re-uploaded under a
different URL, or re-encoded so its blur placeholder differs, will
not match. The panel states this on every pair, with `n=` counts and
an explicit insufficient-data state when a listing has no photo
identity and no blur fingerprint. Coverage over the scan (with
identity / with blur / insufficient, suspected demo counted
separately) is shown in the duplicates tab.

Scoring change: the photos signal now uses canonical identity
(identical-gallery labelling when sets match), and an exact blur
match is its own transparent signal (`blur-fingerprint`, 20/15).
Weights and the ≥50 / ≥2-categories queue rule are otherwise
unchanged; the score stays capped at 100.

## Clusters

Queued pairs are grouped into connected components; clusters of 3+
listings are summarised above the queue (n= members, max score) so
three copies read as one problem, not three pairs.

## Merge suggestions (no auto-merge)

Per pair, `buildMergeSuggestion` proposes a keeper with a transparent
score (published, declared-trust completeness, photo count,
description completeness, cadastral number, assigned agent, older
listing — every point listed). A tie produces **no recommendation**
(insufficient data to choose). The field plan marks each field
keep / fill-from-other / conflict / both-missing; conflicts are never
overwritten automatically. Steps are manual: verify same unit, copy
missing fields via the existing edit dialog, check demand attached
to the other listing (leads/viewings/favorites — **no existing tool
moves it**, stated in the UI), then unpublish the other listing to
draft via the existing confirmed, reversible, audited moderation
flow. Deletion is never suggested.

## Bounds and caveats

- Same bounded scan as Phase 17 (most recent 200 operational rows);
  counts are within-scan, demo-suspected separated.
- Dismissals remain browser-local (Phase 17 tradeoff, unchanged).
- No migration: `gallery_blur_urls` already exists in the queued
  Phase 7 migration; absence degrades to URL-only fingerprints.
- No new API route (existing admin dashboard route extended), so no
  authz-inventory change. Admin UI is Romanian-only, as before; no
  i18n keys added.
- True perceptual hashing would require fetching/decoding photo
  bytes server-side (or hashing at upload into a new column) — not
  done here and not claimed.

## Merge execution (Phase 117)

The advisory suggestion can now be executed by an admin, explicitly,
per pair: choose the canonical listing, dry-run preview (exact counts
of favorites/leads/viewings/offers/photos that would move, and deal
rooms/reports that stay), then execute with a mandatory reason. The
`merge_duplicate_property` RPC (queued migration
`20270101090000_duplicate_merge.sql`, #42, NOT applied) moves
favorites (deduped per user), leads, viewings and offers, unions
gallery photos by canonical identity, fills a missing cover, and
**archives** the duplicate with `merged_into_id/merged_at/merged_by`
— it never hard-deletes. Deal rooms, price history, metrics, reports
and the virtual tour stay on the archived duplicate. Execution writes
one `DUPLICATE_MERGED` audit row (counts only). Re-running the same
merge is idempotent; merging into an already-merged or archived
canonical is refused. Before the migration is applied the UI/API say
the merge is not yet activated and nothing is pretended merged.
