# Listing photo standards

Source of truth in code: `src/lib/photo-standards.ts` (limits + guidance
copy) and `src/lib/image-processing.ts` (processing decisions), enforced
in `src/components/property/image-gallery-uploader.tsx`.

## Enforced (hard limits)

- Formats: JPEG, PNG, WebP (file picker `accept` + type check).
- Max 10 MB per file, max 15 photos per listing.
- Remote photo URLs must be HTTPS and load as a real image; their
  dimensions are checked against the same guidance below.
- At publish, data-URL photos are uploaded to the owned Supabase
  Storage bucket `listing-photos`
  (`src/lib/virtual-tour-publishing.ts: uploadListingImages`, with
  rollback of partial uploads); the listing stores public URLs, never
  base64. A listing whose photos fail to upload is not published.

## Client-side processing (Phase 7 slice 4)

Every file upload gets an explicit decision (`decideProcessing`):

- **Re-encode** (canvas) when EXIF metadata is present (detected from
  the file bytes — JPEG APP1, PNG eXIf, WebP EXIF chunk), dimensions
  exceed 1280 px longest edge, the file is over 600 KB, or the format
  is not JPEG/PNG/WebP. Re-encoding strips EXIF/GPS, applies EXIF
  orientation first (`createImageBitmap` `imageOrientation:
  'from-image'`, so phone photos are not stored sideways), downscales
  to the standard, flattens transparency on white (no black JPEG
  backgrounds), and encodes WebP when the browser really produces it,
  JPEG otherwise, quality 0.8.
- **Keep original** only when in-budget and EXIF-free — re-encoding
  would only lose quality.

## Guidance (warned, not blocked)

- First photo is the cover shown in catalog/compare/shortlist.
- Landscape, at least 1280×960 px recommended; below 800 px wide the
  uploader warns the photo may look soft but still accepts it.
  Portrait and extreme-ratio (>3:1 or <1:3) photos also warn, because
  cards/detail crop to landscape.
- Shoot every room + exterior + view; daylight; no watermarks, no
  stock photos of other properties (stock/Unsplash covers are also a
  demo-data marker — see `docs/demo-cleanup.md`).
- The workbench quality rubric scores photo coverage, so thin
  galleries surface in the agent queue rather than being rejected.

## Broken images

Remote/storage URLs can rot after publication. Listing surfaces
(card, detail hero/thumbnails, detail dialog, lightbox) swap a failed
image once to the local `/property-placeholder.svg`
(`src/components/property/fallback-image.tsx`,
`fallbackSrcFor`) instead of showing a broken-image glyph.

## Blur placeholders — generated, not yet stored

The uploader generates a real blur placeholder from each uploaded
image (16 px longest edge, JPEG data URL) and uses it as the gallery
preview background. It is **not persisted**: `properties.gallery_urls`
is a string array with no parallel metadata column, and inventing a
side channel (URL fragments, localStorage) would be worse than the
gap. Storage design when wanted, following the established migration
pattern:

1. Idempotent migration adding `gallery_blur_urls jsonb` (parallel to
   `gallery_urls`, same length, nullable entries) — next in the manual
   apply queue.
2. Read path: add to the property select with the existing
   missing-column grace fallback (pre-migration = no blur, exactly as
   today); expose as `Property.galleryBlurUrls`.
3. Write paths: uploader returns blur alongside URLs; create
   (`adauga-proprietate-page`) and edit (`managed-properties`) persist
   both arrays; retry without the column pre-migration.
4. Display: `next/image` `placeholder="blur"` + `blurDataURL` on card
   and detail hero.

## Known limits / future work

- No server-side dimension/format verification of stored URLs yet;
  validation is client-side.
- No generated responsive sizes in storage; `next/image` sizing is
  used on cards, raw `<img>` in galleries.
- HEIC (iPhone default) is not accepted; export as JPEG first.
