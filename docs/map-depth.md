# Map depth: radius bands + heat layer (Phase 22)

Catalog map (`PropertyMapView`) gained two opt-in layers, both computed
client-side from the listings already loaded for the current filters
(`src/lib/map-depth.ts`, pure + unit-tested). No new data source, no
migration, no invented figures.

## Radius bands ("Benzi distanță")

- Concentric circles at 0,5 / 1 / 2 / 3 / 5 km around the radius centre,
  or the commute destination when no radius is set. With neither anchor
  the layer asks for one instead of inventing a centre.
- **Straight-line (haversine) distance only — explicitly not an
  isochrone and not travel time.** Roads and traffic are ignored; the
  label says so on the map, in tooltips, and in the text legend. Real
  driving time remains the OSRM commute panel (see `docs/commute.md`).
- The legend lists each annulus (0–0,5 … > 5 km) with `n=` real
  listings, demo listings excluded but counted, and the median sale
  €/m² only when at least 3 EUR sale samples exist (rent never mixed).

## Heat layer ("Hartă termică": Densitate / Preț €/m²)

- Fixed ~1,1 × 1,1 km grid cells over the loaded listings. Density mode
  colours by real-listing count per cell; price mode by median sale
  €/m² per cell (EUR sale, price > 0, area > 0).
- Demo listings are excluded from every count/median, counted
  separately, and demo-only cells are never drawn. Listings without
  coordinates are counted in the legend, never placed.
- Insufficient states: fewer than 5 real located listings overall → no
  heat pattern is drawn, with an explanatory message. A cell with
  fewer than 3 sale samples shows grey/dashed "eșantion insuficient"
  with its real `n=`; if no cell qualifies in price mode, the legend
  says so instead of showing a gradient.

## Keyboard / screen-reader alternative

Toggles are ordinary buttons (`aria-pressed`). The band anchor can be
set from the keyboard via the destination coordinate input in the
commute panel. Every figure encoded by colour is repeated as text in
the legend under the map (per-band and per-cell `n=`, medians,
exclusions), so the layers are not colour-only information. The
catalog list remains fully navigable without the map.

Layer toggles are local UI state (not in the catalog URL) — they
describe the current result set, they do not filter it.
