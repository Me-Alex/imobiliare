# Listing quality coach (Phase 43)

Owner fix-it flow over the existing quality rubric, on
**Proprietățile mele**. Source of truth: `src/lib/listing-quality-coach.ts`
(pure derivations), rendered by
`src/components/property/listing-quality-coach.tsx`.

## What existed before

- The rubric (`getPublishedPropertyQuality` in
  `src/lib/property-publication-readiness.ts`): 11 equal-weight
  criteria — title ≥ 20 chars, description ≥ 180, price+area, rooms,
  address+zone, map pin, cover photo, ≥ 5 photos, ≥ 4 amenities,
  year built, active virtual tour. Score = share passed.
- Owner dashboard listed criteria pass/missing; Proprietățile mele
  showed score + first recommendation. Neither deep-linked to the
  field to fix.
- Photo standards (`docs/listing-photo-standards.md`): max 15 photos,
  10 MB, landscape ≥ 1280×960 recommended, warn below 800 px wide,
  first photo is the cover, shoot every room. Only URLs are stored —
  no dimensions, no room labels.
- Two honesty bugs: a missing map pin scored as present
  (`Number(null)` is 0), and the amenities criterion was unreachable —
  no UI could set amenities and the owner load did not fetch them.

## What the coach adds

- **Grouped progress** (Text / Detalii / Localizare / Fotografii /
  Extra) as passed/total per group, plus the rubric score.
- **Ordered fix steps**: editable-in-dialog first, then high
  priority, then rubric order. Each step quotes the real current
  value as evidence (e.g. "Sunt salvate 3 din minimum 5 fotografii")
  and "Repară acum" / "Deschide câmpul" opens the edit dialog
  scrolled to the section and focused on the field.
- **Non-editable criteria stay honest**: map pin (set at creation, no
  map editor in the dialog) and virtual tour (publication flow) are
  listed with where they are actually fixed, never pointing at a
  field that does not exist.
- **Photo checklist** from stored URLs only: cover present, ≥ 5,
  ≤ 15, no duplicate URLs, all stored HTTPS (data: URLs flagged as
  not yet uploaded), cover is first in gallery. Dimensions/orientation
  and room coverage are **unknown** — not stored, shown as guidance
  from the standards, excluded from the photo progress denominator.
- **Amenities are now reachable**: loaded with the owner portfolio
  (extended select with missing-column grace; absent = "not loaded",
  not empty), editable in the dialog as comma-separated real
  amenities, persisted on save (dropped on retry if the column is
  missing, so the edit itself never fails over it).
- **Map-pin scoring fixed**: null/empty, exactly 0,0, and
  out-of-range coordinates no longer pass. Scores of listings
  without a pin drop by one criterion — that is the honest number.
- **Demo labelled**: suspected demo rows carry their reasons on the
  card and are excluded from the portfolio coach aggregates
  (complete / needing fix / average score / most common next fix),
  with the excluded count stated.

## Limits

- No migration: everything derives from stored fields. Queued
  migrations stay at 19; the next would be the 20th.
- Photo quality beyond URL-level checks (dimensions, watermarks,
  room coverage) remains unverifiable until dimensions/labels are
  stored; the checklist says so instead of guessing.
- The owner-dashboard quality card is unchanged; the fix-it flow
  lives where the edit dialog is.
