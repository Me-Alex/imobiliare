# Listing photo standards

Source of truth in code: `src/lib/photo-standards.ts` (limits + guidance
copy), enforced in `src/components/property/image-gallery-uploader.tsx`.

## Enforced (hard limits)

- Formats: JPEG, PNG, WebP (file picker `accept` + type check).
- Max 10 MB per file, max 15 photos per listing.
- Uploads are downscaled client-side to a 1280 px longest edge and
  re-encoded as JPEG before storage — originals are not kept.
- Remote photo URLs must be HTTPS and load as a real image.

## Guidance (warned, not blocked)

- First photo is the cover shown in catalog/compare/shortlist.
- Landscape, at least 1280×960 px recommended; below 800 px wide the
  uploader warns the photo may look soft but still accepts it.
- Shoot every room + exterior + view; daylight; no watermarks, no
  stock photos of other properties (stock/Unsplash covers are also a
  demo-data marker — see `docs/demo-cleanup.md`).
- The workbench quality rubric scores photo coverage, so thin
  galleries surface in the agent queue rather than being rejected.

## Known limits / future work

- No server-side dimension/format verification of stored data URLs yet;
  validation is client-side.
- No owned image storage pipeline with generated sizes/blur placeholders
  yet (deferred since Phase 4); cover/gallery URLs are stored as given.
- HEIC (iPhone default) is not accepted; export as JPEG first.
