# Demo-data cleanup (before public launch)

The built-in demo catalogue (`src/lib/mock-data.ts`) is labelled and
excluded from computed figures, JSON-LD and the sitemap — but demo rows
*seeded into the real Supabase database* have no `is_demo` marker and
would present as real listings. This is the removal procedure. It is
manual on purpose; nothing here runs automatically.

## Markers (same in code, admin and SQL)

`src/lib/demo-detection.ts` suspects a row when any of these hold:

- slug matches one of the 9 demo-catalogue slugs;
- title/description contains „demonstrativ";
- cover/gallery photos are Unsplash stock URLs;
- row created before 2025.

Admin → Operațiuni shows an urgent work item with the suspected count
whenever it is above zero. Suspected ≠ confirmed: a real listing could
legitimately use a stock photo or predate 2025.

## Procedure

1. **Backup first** (Supabase point-in-time recovery or a dump).
2. Open `supabase/manual/demo-cleanup.sql` in the Supabase SQL editor.
3. Run **section A** (read-only). Eyeball every row and its `motive`.
4. Check the deal-rooms query in the comment: `deal_rooms.property_id`
   is `ON DELETE RESTRICT`, so demo properties with deal rooms refuse
   deletion. Investigate those by hand; do not force.
5. Run **section B**. It deletes only strong-marker rows (demo slug,
   or demo text + stock photos) inside a transaction ending in
   `ROLLBACK`, returning the affected rows. If every returned row is
   confirmed demo, change `rollback;` to `commit;` and re-run.
6. Rows with only weak markers (old, or Unsplash-only) remain: confirm
   each in section A output and delete individually by `id`, or replace
   their photos/text if they are real listings.
7. Run **section C**: if the agency legal profile still holds
   DEMO-marked values, replace them with real company data via the
   admin compliance UI before generating real documents.
8. Re-run section A — expected: zero rows. Confirm the admin work item
   disappeared, and that the public catalogue shows only real listings.

## Also check (D1 / local SQLite)

`prisma/seed.ts` seeds the local SQLite/D1 catalogue with Unsplash
covers. That data is only served in explicit demo mode or when nothing
is configured, so it cannot leak into a configured production deploy —
but if the production D1 database was ever seeded, repeat the same
marker checks against its `Property` table before launch.
