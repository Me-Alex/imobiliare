# Monthly market report (Phase 47)

`/raport-piata?luna=YYYY-MM` generates a monthly market report **on
demand** from recorded platform data only. Logic:
`src/lib/market-report.ts`; page:
`src/components/market-report/market-report-page.tsx`; route:
`src/app/raport-piata/page.tsx`. No migration and no stored state: the
report reuses `property_price_history` (Phase 5 slice 2) through the
Phase 32 zone price index, joined to the currently published listings.
Pre-migration (history table absent) the monthly sections show the
honest no-recordings state; the demo catalogue never enters a figure.

## What the report contains

- **Recorded price changes in the month**, sale and rent separately:
  recordings, distinct listings, direction counts (increased /
  decreased / unchanged) from each change's recorded previous price in
  the same currency, currency switches and unknown-direction changes
  counted apart, and the median percent change with its n= (withheld
  below `MIN_MEDIAN_SAMPLE` = 3).
- **Zone index for the month**: each zone's sale €/m² and rent €/month
  point from the price index, with index value, n=, recordings in the
  month, and change vs the previous sufficient point naming any gap
  months. Months before a zone's first or after its last recorded
  change are explicit gap states; a month with 0 recordings is labelled
  as carried recorded prices; insufficient samples show n= and no
  median. Zones with published listings but no usable recording are
  listed by name.
- **Snapshot at generation** (labelled as such, never as the report
  month): real published listings loaded, sale/rent counts, median
  €/m² with IQR (quartiles only from 4), median rent, type/room
  distribution, demo/unpublished exclusions, and listings created in
  the report month and still published (retired ones are absent, so it
  is not that month's intake).
- **Coverage and gaps**: recordings used/excluded (initial baselines,
  unusable, demo/unpublished/unknown), recorded range, truncation of
  the bounded history read (newest 5,000, +1 probe), the bounded
  catalogue load, partial-current-month and before/after-range notes.
  The same gap notes ship verbatim in the CSV/text exports.

Month choice: `?luna=YYYY-MM` (UTC calendar months, matching the
index). Invalid or future months fall back to the default month with a
stated reason; the default is the latest month with usable recordings,
else the last complete month — never the current partial month by
default. Quick links list the most recent 12 recorded months (older
ones counted, reachable via the picker).

## Export / print

- Print/PDF uses the existing mechanism (`window.print()` + the global
  print stylesheet that drops site chrome; picker and actions are
  `print:hidden`). The PDF is produced by the browser's print dialog;
  the server generates and stores no file.
- CSV and plain-text downloads serialise exactly the figures on the
  page, n= and gap states included; insufficient/gap cells export an
  empty value with the state. CSV cells use the Phase 36
  formula-injection escape.

## Limits (also stated on the page)

- **Not an archived edition.** Regenerating a past month recomputes
  from listings still published then; unpublished listings drop out and
  zone/area/transaction are current values, so figures can change. The
  generation timestamp is part of the report.
- Asking prices only, EUR only, sale/rent never mixed; not transaction
  prices and not an ANEVAR valuation. No trend language: changes state
  their basis point and any gap.
- Orientative zone figures (`avgPriceSqm`, demand) and the legacy
  weekly `MarketData` series are never used — no verifiable provenance.
- The catalogue load is bounded (the route requests 500; the Supabase
  read caps lower), so published listings beyond the load do not enter
  the figures; the loaded count is stated. The history read bound is
  stated when it truncates.
- No EN page yet; the RO page is canonical. Footer, sitemap,
  price-index and market-analysis links only (header nav unchanged).
