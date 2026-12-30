# Viewing day planner (Phase 24)

## Inventory (before this phase)

- Viewings are `public.appointments` rows mapped to `Vizionare`
  (`src/lib/types.ts`, `listViewings`/`mapViewing` in
  `src/lib/viewing-documents.ts`): recorded date/start/end are already
  Europe/Bucharest wall times; statuses are
  pending/confirmed/checked_in/completed/cancelled*/no_show.
- The appointments query already joined `properties(title, address,
  owner_id)` but `mapViewing` dropped the address; coordinates/zone/city
  were not selected. Properties record `address, zone, city, lat, lng`
  (base columns, see `PROPERTY_BASE_SELECT`).
- The account page (`vizionarile-mele`) grouped viewings by process
  stage (active/follow-up/history) with search/status filters — no
  per-day plan, no gap/overlap check, no calendar export, no print view.
  No `.ics` generation existed anywhere.

## What was added

- `Vizionare` gains optional recorded location fields
  (`propertyAddress/Zone/City/Lat/Lng`); both appointment selects now
  fetch them and `mapViewing` copies them, validating coordinates are
  finite numbers. Absent stays absent — no migration needed (base
  columns), so none was added.
- `src/lib/viewing-day-planner.ts` (pure, explicit `ViewingDayInput`):
  - groups upcoming (from today, Europe/Bucharest) confirmed +
    checked_in viewings by day in booked chronological order; pending
    rows are a separate, labelled list per day; completed/cancelled/
    no_show excluded; unparseable date/time rows are reported as
    invalid, past rows counted as excluded.
  - per confirmed stop: gap from previous end, flags for overlap,
    short gap (< 30 min, an explicit threshold — not a travel
    estimate), invalid interval (end ≤ start), missing coordinates;
    pending rows that overlap a confirmed one are flagged.
  - straight-line (haversine) leg distance from the previous confirmed
    stop when both have recorded coordinates, labelled distance — never
    travel time. A nearest-neighbour suggested order is computed only
    when every confirmed stop that day has coordinates; it never
    changes booked times and says so when it differs. Otherwise the
    reason it cannot be computed is shown.
  - `.ics` export: `VTIMEZONE` Europe/Bucharest (EET/EEST DST rules),
    `DTSTART/DTEND;TZID=Europe/Bucharest`, RFC 5545 escaping and
    75-octet folding, CRLF. `LOCATION` only when an address is
    recorded; no contact details and no private notes ever. Pending
    rows are excluded by default and exported only on explicit request
    as `STATUS:TENTATIVE`; invalid-interval rows are excluded.
- `src/components/viewing-day-planner.tsx` on `vizionarile-mele`
  (above the stage tabs, hidden when nothing upcoming to plan):
  per-day sections, confirmed vs pending separation, flag alerts,
  suggested-order line, two `.ics` download buttons (confirmed /
  including pending) and a print button with a print-only plain-text
  itinerary (`print:hidden` screen section, `hidden print:block`
  print block — same pattern as document checklist/valuation).

## Limits

- An end time recorded on the following day maps to a wall time earlier
  than the start and is flagged invalid-interval rather than rolled
  over; such rows are excluded from `.ics`.
- Straight-line distance ignores roads/traffic by design; real driving
  time stays in the commute panel (OSRM).
- Print uses `window.print()`; other page content may also print,
  as with the existing print surfaces.
