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

## Preparation (Phase 84)

Shoot checklist + gallery readiness warnings live in
`src/lib/photo-standards.ts` (`PHOTO_SHOOT_CHECKLIST`,
`assessPhotoReadiness`), shown in the uploader; see
[`photography-preparation.md`](photography-preparation.md). Warnings
only — publishing is never blocked, and a missing photo is never
replaced with stock imagery.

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

## Blur placeholders — generated and stored (Phase 7 slice 9)

The uploader generates a real blur placeholder from each processed
upload (16 px longest edge, JPEG data URL). It persists in
`properties.gallery_blur_urls` (jsonb, parallel to `gallery_urls`,
nullable entries; migration `20261229040000`, 9th in the manual
queue). Alignment is by index, so the data:-URL → storage-URL rewrite
at publish cannot detach a blur from its photo. Remote-URL photos get
null — no placeholder is invented for a photo we did not process.

- Reads select the column with missing-column grace (pre-migration =
  no blur, exactly as before); writes retry without it.
- Display: card uses `next/image` `placeholder="blur"`; detail
  hero/thumbnails show it behind the loading image.
- Entries are validated app-side (`src/lib/gallery-blur.ts`): small
  inline JPEG/WebP data URLs only.

## Known limits / future work

- No server-side dimension/format verification of stored URLs yet;
  validation is client-side.
- No generated responsive sizes in storage; `next/image` sizing is
  used on cards, raw `<img>` in galleries.
- HEIC (iPhone default) is not accepted; export as JPEG first.
