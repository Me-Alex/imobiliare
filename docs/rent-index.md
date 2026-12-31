# Rent index (Phase 65)

`/indice-chirii` is a rent-only view built by `src/lib/rent-index.ts` and
`src/components/rent-index/rent-index-page.tsx`. It keeps two different
figures apart and never blends them:

- **Recorded rents over time** — the monthly platform series and the
  per-zone summaries come from the Phase 32 price-index engine
  (`computeZonePriceIndex`) over `property_price_history`: `initial`
  baselines excluded (no backdated history), a listing enters at its
  first recorded change, months with no new recordings carry the last
  recorded rents and are labelled as gaps (count and longest run stated),
  the series never extends before the first or after the last recording,
  and medians are hidden below n=3 with the insufficient state shown.
  The platform series is the same engine run over all zoned rent listings
  pooled into one bucket, so platform and zone figures share one method.
  Per-zone rows link to the full series anchors on `/indice-preturi`.
- **Current asking rents** — a snapshot median of rents asked right now
  on published listings, platform-wide and per zone. It is labelled
  asking everywhere and is never presented as a transacted/contracted or
  "market" rent, nor averaged into the recorded series.

Honesty rules: EUR only in every figure, other currencies excluded and
counted per currency (never converted); demo and unpublished listings
excluded and counted; declared deposit and advance months (Phase 21) are
separate medians, never folded into rent; zone-less rent listings count
in the asking platform figure (stated) but not in the recorded series.
Bounds are stated on the page: catalogue scan capped at 500 published
listings, history read capped at the price-index limit with a truncation
note. No migration, no API route.
