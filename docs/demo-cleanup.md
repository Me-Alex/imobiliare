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

## Offline dry-run report (Phase 73, before touching the database)

Export `public.properties` rows as JSON (Supabase table editor or a
`select id, slug, title, description, cover_image_url, gallery_urls,
created_at, status …` export), then:

```bash
bun run report:demo-cleanup -- <export.json>
```

The tool reads only that local file — no database connection, no
deletion, and it refuses `--apply`/`--delete`-style flags. It splits
rows into **strong** (section B below would delete them), **weak**
(suspected by the app heuristic, manual review only) and **clean**.
Note the deliberate asymmetry it preserves: the app heuristic also
flags `demo —`/`(demo)` text, but section B deletes only on demo slug
or `demonstrativ` text + Unsplash photos, so those rows report as
weak, never strong. The report is a review aid; section A in the SQL
editor remains the source of truth at cleanup time.

## Procedure

1. **Backup first** (Supabase point-in-time recovery or a dump).
2. Open `supabase/manual/demo-cleanup.sql` in the Supabase SQL editor.
3. Run **section A** (read-only). Eyeball every row and its `motive`.
   Then **section A2** (read-only): strong/weak counts — the strong
   count is section B's exact blast radius — plus the deal-rooms
   blocker query.
4. The A2 deal-rooms query must return zero rows:
   `deal_rooms.property_id` is `ON DELETE RESTRICT`, so demo
   properties with deal rooms refuse deletion. Investigate those by
   hand; do not force.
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
