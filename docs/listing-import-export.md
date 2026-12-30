# Listing import/export CSV (Phase 36)

On **Proprietățile mele** (OWNER/AGENT/ADMIN), panel „Import / export CSV".
Code: `src/lib/listing-import-export.ts` (pure parse/validate/serialise),
`createImportedListing` in `src/lib/managed-properties.ts`,
`src/components/property/listing-import-export-panel.tsx`.
No migration, no new API route.

## Export

- Only the caller's own managed listings (the rows already loaded on the
  page; admin = whole portfolio, as that page already shows). Never the
  public catalogue.
- Real recorded fields: id, slug, title, description, type, transaction,
  price, currency, area, rooms, bathrooms, floor/total floors, year,
  address, zone, sector, city, lat/lng, status, featured, cover +
  gallery URLs (` | `-separated), created/updated.
- Demo labelling: Supabase has no `is_demo` column, so rows matching the
  demo-detection heuristic export `demo_suspect=da` with
  `demo_reasons`; everything else `nu`. Suspicion, not proof — the panel
  says how many rows are marked.
- Formula-injection escaping: string cells starting (after whitespace)
  with `= + - @ | %` or a tab/CR get a leading apostrophe; validated
  numeric cells (e.g. negative longitude) are emitted plain. BOM + CRLF
  + RFC 4180 quoting so Excel keeps Romanian diacritics.

## Import (dry-run first, then create)

1. Choose a CSV (comma or semicolon, English or Romanian headers —
   `titlu/pret/suprafata/camere/adresa/zona…`). A header-only template is
   downloadable; it deliberately has no example row.
2. Dry-run creates nothing: per-row errors (required fields mirror the
   publish form: title ≤80, description, known type, VANZARE/INCHIRIERE,
   price/area > 0, rooms unless land, floor ≤ total floors, year
   1800–current, sector 1–6, lat/lng together and in range, gallery as
   public http(s) URLs only), warnings (unknown zone kept verbatim,
   `featured`/`status`/`demo_suspect` in the file are not honoured),
   and duplicate detection — same id/slug, or same normalised
   title+address, against both the file itself and the caller's
   existing listings. Unknown columns are listed and ignored; missing
   required columns fail the file. Caps: 50 rows, 1 MB.
   Romanian numbers parse (`185.000`, `85,5`, `1.250,50`).
3. Confirm creates only valid, non-duplicate rows, sequentially, through
   the same `properties` insert the publish form performs (same payload
   fields, same owner/agent assignment for RLS, status `PUBLISHED`).
   Differences, stated in the UI: no image upload (URLs only), no
   virtual tour, no trust fields, never featured.
4. No fake success: there is no cross-row transaction. A failed row is
   reported with the database message and the batch continues; the
   result list is per row. After a run the preview is discarded, so
   re-importing requires a fresh dry-run — which then flags the created
   rows as duplicates.

Round-trip: exporting and re-importing your own file flags every row as
a duplicate instead of creating copies; importing it into an empty
account recreates the listings (new ids/slugs, published, unfeatured).

## Limits

- Import publishes immediately, exactly like the form — there is no
  draft-then-review step (only admins can change status today, so
  imported drafts would dead-end for owners/agents). The panel says so
  before the file is chosen.
- Photos are referenced by URL, not copied into storage; if the source
  URL dies, the listing image dies with it.
- Trust fields, virtual tours and price history do not travel in CSV.
