# Real listings readiness (Phase 79, preparation)

Status: **tooling ready — no real inventory added, none invented.**
The catalogue becomes real only when the operator imports/publishes
real listings and removes demo rows (`demo-cleanup.md`). This phase
adds the quality gate that makes that moment safer, plus the
operator sequence around it.

## What exists (inventoried)

- Publish form + CSV import dry-run (`listing-import-export.md`,
  Phase 36): hard validation, duplicate detection, per-row results.
  Import publishes valid rows immediately, like the form — there is
  no draft-review step, so quality must be caught in the dry-run.
- Trust fields (Phase 5) are **not** carried by CSV: imported
  listings start trust-undeclared until completed in the edit form.
- Quality coach (Phase 43) for published own listings; admin
  data-quality queues (duplicates/stale/trust gaps, Phases 17/62)
  after the fact; photo standards (`listing-photo-standards.md`).
- Demo catalogue is labelled and excluded from stats/sitemap/JSON-LD;
  demo rows seeded in the real database are the operator's cleanup.

## New: dry-run readiness gate (`src/lib/listing-readiness.ts`)

Warnings only — never blocks a valid row, never edits or fills data:

- Photos: none / fewer than 5 / more than the 15-photo standard
  (count only; URL reachability and dimensions are not verified).
- Price sanity, EUR digit/currency-error heuristics with exported
  thresholds: sale < 10.000 €, rent > 20.000 €/month, sale €/m²
  outside 100–20.000. Every message says "euristică, nu evaluare";
  non-EUR prices are not judged. This is not valuation and makes no
  claim about market prices.
- Short description (<80 chars), missing rooms/year (non-land),
  no map pin, zone outside the standard list (kept verbatim).
- Trust: `trust:not-carried` on every imported row (complete after
  publish), or the exact missing fields when a source carries them.

The import panel shows the gate summary (ready / to-review, warning
counts by id) and per-row "Pregătire:" warnings inside the existing
dry-run, before the publish button. Invalid/duplicate rows are not
assessed — their errors already say what to fix.

## Operator sequence for real inventory

1. Demo cleanup first (`demo-cleanup.md` + `bun run report:demo-cleanup`):
   remove/flag seeded demo rows so real and demo never mix unlabelled.
2. Prepare the CSV from real listings only (template in the panel;
   photos as public http(s) URLs you control — if the source URL
   dies, the listing image dies with it).
3. Dry-run: fix errors, duplicates, **and** readiness warnings in
   the file; re-run until the gate is quiet or each remaining
   warning is a conscious decision.
4. Confirm import; per-row results are the record — failed rows are
   reported with the database message, never claimed created.
5. After publish, per listing: complete trust fields, verify cover/
   gallery actually load, check the public page + zone page, and
   run the quality coach on Proprietățile mele.
6. Spot-check the catalogue signed-out: real listings only, demo
   labelled/absent, sitemap contains the new listing URLs
   (`live-verification.md` smoke covers the sitemap shape).
