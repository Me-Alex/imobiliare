# Photography preparation (Phase 84)

Source of truth in code: `src/lib/photo-standards.ts`
(`PHOTO_SHOOT_CHECKLIST`, `assessPhotoReadiness`), shown in the
uploader (`src/components/property/image-gallery-uploader.tsx`) and
reused by the Phase 79 readiness gate. Hard limits and processing are
in [`listing-photo-standards.md`](listing-photo-standards.md).

## Principle

Only real photographs of the actual property, taken by the lister or
used with rights. A missing photo is never filled in — nu se înlocuiește cu stock, randări prezentate ca fotografii sau imagini ale altor proprietăți. The hero/marketing imagery is unchanged by this
phase — no real shoot assets exist yet, so nothing was swapped in.
Stock/demo-suspect covers remain a demo-data marker
([`demo-cleanup.md`](demo-cleanup.md)) and a readiness warning.

## Shoot checklist (as shown in the uploader)

1. **Proprietatea reală** — only this property, with usage rights.
2. **Lumină de zi** — curtains open, avoid shooting into the window.
3. **Ordine** — personal items, documents, family photos and screens
   with personal data out of frame.
4. **Acoperire** — every room in order, balcony/terrace, exterior.
5. **Coperta** — best room or exterior, landscape, no people/pets/
   visible plates; the first photo is the catalog cover.
6. **Detalii** — view, finishes and the amenities the text declares,
   so photos support the listing copy.
7. **Tehnic** — landscape, at least 1280×960 px, max 15 photos, max
   10 MB each, JPEG/PNG/WebP; delete duplicates and blurred frames.

## Readiness warnings (never a block)

`assessPhotoReadiness` warns on: no photos/cover, fewer than 5, more
than the 15 standard, stock-suspect cover, known small (<800 px wide)
or portrait dimensions. Unknown dimensions are stated as unknown,
not judged; photo *content* (rooms, tidiness, rights) cannot be
verified automatically and the assessment says so. Publishing is
never blocked by these warnings — the Phase 79 gate semantics
(warnings-only) are preserved.

## Operator sequence for a real shoot

1. Schedule daylight access; declutter per checklist steps 2–3.
2. Shoot coverage in order (step 4), cover first in the upload order.
3. Select ≤15, delete duplicates/blurred, check dimensions.
4. Upload through the listing form (EXIF/GPS stripped, downscaled,
   blur placeholder generated) or reference HTTPS URLs you control.
5. After publish: open the catalog card and detail signed-out; confirm
   the cover crop, gallery order and that no personal data is visible.
