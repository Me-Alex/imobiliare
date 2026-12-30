# Valuation (comparable-based, Phase 7 + Phase 41 depth)

`/evaluare` estimates from real published listings only — no AI model,
no hardcoded €/m² fallback. Logic: `src/lib/valuation.ts`
(`comparables-v2` since Phase 41); route: `POST /api/valuation`
(public, rate-limited, bounded 500-listing catalogue load, sample size
reported); UI: `src/components/features/valuation-result.tsx`;
export: `src/lib/valuation-report.ts`. No migration: everything is
computed from the loaded catalogue and exported client-side, so this
phase adds nothing to the queued-migration count.

## Methodology (also stated on the page)

- Sample: published, non-demo, EUR listings of the same transaction
  kind (sale/rent never mixed) with price > 0 and area > 0. Demo and
  unusable listings are excluded **and counted** in the result.
- Tier widening: zone+type → zone → sector+type → platform+type →
  platform. The narrowest tier with n ≥ 8 wins, else the narrowest
  with n ≥ 3, else an explicit insufficient-data state with per-tier
  counts and no figure.
- Headline: median €/m² × subject area. Range: interquartile
  (Q1–Q3) at n ≥ 4, else observed min–max.
- Floor / year / condition are listed as explicitly unquantified —
  the platform has no verified adjustment coefficients, so none are
  invented or applied.
- Comparables shown are actual listings (nearest by area, then
  rooms, capped at 8), linked by slug. Prices are asking prices, not
  transaction prices; the estimate is not an ANEVAR valuation.

## Phase 41: dispersion, bands, sensitivity, export

- **Dispersion**: Q1/Q3, IQR, IQR/median %, observed min–max, all
  with n=. Below n=4 quartiles/IQR are null (false precision), not
  interpolated into existence.
- **Empirical bands, not confidence intervals**: central band =
  Q1–Q3 (min–max below the quartile sample); outer band = 10th–90th
  percentile, shown only at n ≥ 10 — below that the result states
  the count and why the band is withheld. The bands describe where
  the comparable listings sit; they are not a probability statement
  about the subject property, and UI + exports say so.
- **Confidence grade** is a transparent heuristic over the sample
  only: `ridicata` needs n ≥ 12 and IQR/median ≤ 25%, `moderata`
  n ≥ 8 and ≤ 40%, otherwise `scazuta`. The exact inputs and
  thresholds travel in `gradeBasis` and are rendered/exported.
- **Sensitivity table**: headline row plus subgroup rows of the same
  sample — zone-only, type-only, rooms same/−1/+1, area
  similar (±30%)/smaller/larger, created in the last 90 days (by
  platform `createdAt`; future-dated rows excluded). Each row carries
  n=, subgroup median €/m², implied value and Δ €/% vs the headline.
  Subgroups with n < 3, equal to the whole sample, or identical in
  membership to an earlier row are omitted, never padded. Rows are
  shown, never silently applied. The pre-Phase-41 two sensitivity
  lines are derived from the table so the two cannot drift.
- **Export report**: CSV and plain-text downloads (plus the existing
  print view), built client-side from the exact result object —
  subject inputs, exclusions, dispersion, bands, sensitivity table,
  comparables, disclaimer. Nothing is recomputed at export time.
  CSV cells use the Phase 36 formula-injection escape. An
  insufficient-data result exports counts and tier table, no value.
- **History grace**: browser-local history entries saved under
  `comparables-v1` still render and export; the Phase 41 sections
  are stated as unavailable for them instead of being fabricated.
  Only non-comparable (pre-Phase-7 AI) entries are flagged legacy.

## Limits

- The catalogue load is bounded (first 500 published listings); the
  response reports `catalogueSize` / `catalogueIsDemo`. A demo
  catalogue yields the insufficient-data state because demo rows are
  excluded, which the counts make visible.
- Asking-price medians inherit listing-price bias; wide dispersion
  is surfaced via the grade/bands rather than hidden.
- No EN valuation page yet; the RO page is canonical.
