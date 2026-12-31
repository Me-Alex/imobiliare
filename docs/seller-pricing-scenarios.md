# Seller pricing scenarios (Phase 93)

Owner dashboard card (`#seller-pricing-scenarios`) under the insights
panel: arithmetic scenarios at percents the seller chooses (defaults
−10/−5/0 are editable starting steps, not advice), applied to the
current asking price, with €/m² when the area is known and the change
versus the first recorded price when a baseline exists.

## Context, recorded only

- **Recorded drops** from `property_price_history` (Phase 5 slice 2,
  bounded read via `fetchPropertyPriceHistory`). Initial baseline rows
  are never drops; currency-switch changes are excluded from drop math
  and counted. A null history renders "recording unavailable", never
  "no drops". Demo listings show no scenarios or context.
- **Viewing feedback** from the Phase 53 aggregate already loaded by
  the dashboard: responses n= always shown; price-value average and
  „preț mare”/„preț corect” tag counts only at or above
  `FEEDBACK_AGGREGATE_FLOOR` (3), with the dimension's own n=.
  Below the floor: explicit insufficient-data state.

## Honesty rules

- Labelled scenarios, **not predictions**: no estimated views,
  inquiries, offers, time-to-sell, sale price or recommended price
  (`SELLER_SCENARIO_DISCLAIMER` in the card).
- User percents are validated to −50%…+50%, deduplicated, max 6;
  rejected values are reported, never silently clamped.
- Scenarios write nothing back. Changing the price stays in the
  listing edit flow, after which the change is recorded in history.

Logic: `src/lib/seller-pricing-scenarios.ts`; tests:
`src/lib/seller-pricing-scenarios.test.ts` (arithmetic/labelling, drop
exclusions, unavailable history, feedback floor both sides, percent
rejection, missing price, disclaimer).
