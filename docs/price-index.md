# Zone price index (Phase 32)

`/indice-preturi` shows the monthly evolution of asking prices per zone,
computed **only** from recorded rows in Supabase `property_price_history`
(Phase 5 slice 2, trigger-written) joined to the currently published
listings they belong to. Logic: `src/lib/price-index.ts`; bounded read:
`getRecordedPriceHistoryRows` in `src/lib/supabase-properties.ts`
(newest 5,000 recordings across the loaded catalogue, +1 truncation probe
that the page states when hit). No migration: the index reuses the
existing history table, so it needs only that table's migration
(`20261228130000`) applied; pre-migration the page shows the honest
no-recordings state.

## Methodology (also stated on the page)

- **`initial` baseline rows are excluded.** For listings that predated
  recording, the baseline carries the price at migration time but is
  dated at the listing's `created_at`; using it as a dated point would
  invent history. A listing enters the index at its first recorded price
  **change**, not at publication.
- A monthly point is the median of the recorded price **in force at
  month end** (each listing's latest recorded price at or before that
  month). Sale = median €/m², rent = median €/month; the series are
  separate and never mixed. EUR only.
- A month with no new recordings keeps the last recorded prices and is
  labelled `0 înregistrări în lună`. Nothing is interpolated, and the
  series is never extended before the first or after the last recorded
  change in the zone.
- Below `MIN_MEDIAN_SAMPLE` (3) listings a point is an explicit
  insufficient-sample state: n= shown, median/index null. Index 100 is
  the first sufficient point; change vs the previous sufficient point
  states any gap months.
- Demo, unpublished and unknown listings never enter a figure; zones
  with published listings but no usable recording are listed by name
  with no point.

## Limits

- Zone, area and transaction are the listing's **current** values —
  history rows do not record them — and only listings still published
  today are included, so sample composition changes over time. Every
  point carries its n= for exactly this reason.
- It is an asking-price index of listings whose price changed at least
  once while recording, not a transaction-price index.
- The catalogue load is bounded (first 500 published listings, same as
  zones/projects) and the history read is bounded (above); both bounds
  are stated on the page when they bite.
- No EN page yet; the RO page is canonical. Footer + sitemap link only
  (header nav unchanged).
