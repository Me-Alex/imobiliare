# Zone comparison (Phase 42)

`/zone` already had a sortable evidence table for all zones and
`/zone/[slug]` had per-zone evidence + OpenStreetMap surroundings.
Phase 42 adds a side-by-side comparison of 2–4 selected zones,
embedded on `/zone` below the evidence table. The selection lives in
the URL — `/zone?compara=slug1,slug2#comparare-zone` — so a
comparison is shareable; unknown slugs and slugs beyond the cap are
reported in the UI, never silently dropped. Logic:
`src/lib/zone-compare.ts`; UI: `src/components/zone/zone-compare.tsx`.
No migration: everything is computed from the loaded catalogue plus
the existing per-zone OSM endpoint, so the queued-migration count is
unchanged (next would be the 20th).

## Honesty rules

- **No ranking.** Columns keep the order the user selected them;
  nothing is sorted by price, scored, or declared a winner. Deltas
  are measured against the first selected zone (labelled as the
  reference) and against the platform median.
- **Deltas need a basis.** A €/m² delta is computed only when both
  medians exist under the zone-evidence sample floor (n ≥ 3), and it
  always shows both sample sizes. Either side below n = 8 flags the
  delta as a weak basis. When the two Q1–Q3 intervals overlap, the
  overlap is stated next to the delta — a median gap inside
  overlapping spreads is not presented as a clear separation.
- **Demo excluded and labelled.** Demo listings never enter a median
  and are counted per zone; demo zones carry a badge and get no OSM
  fetch or counts.
- **Orientative reference quarantined.** `avgPriceSqm` is shown in
  its own row, labelled unverified, and never used in any delta.
- **Insufficient states are explicit.** Median €/m², median sale
  price/area and median rent each show "Eșantion insuficient" with
  the actual n= below their floor; sale and rent are never mixed.
- **OSM counts with their basis.** Per category (metro, tram, bus,
  schools, kindergartens, parks): named, deduped points in the
  existing 1.5 km radius around the median position of the zone's
  real coordinated listings, nearest named point + straight-line
  distance, coordinated-listing n= and fetch date. Below the
  centroid minimum the state is "too few coordinated listings
  (n=…, minim 3)"; fetch failure is "indisponibil", never zeroes —
  a real zero count stays zero and is distinct from no data. OSM
  coverage can be incomplete; absence is not absence in reality
  (stated on the page, ODbL attribution kept).

Prices are asking prices from active listings, computed on the day
shown, not transaction prices. English zone pages keep their
existing evidence/OSM sections; the comparison is RO-canonical like
valuation.
