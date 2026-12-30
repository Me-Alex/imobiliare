# Mortgage scenario comparison (Phase 33)

Side-by-side comparison of mortgage scenarios the user types in from
their own offers, on `/calculator-ipotecar#comparatie-credite`
(`src/components/property/mortgage-comparison.tsx`, math in
`src/lib/mortgage-comparison.ts`, annuity reused from
`mortgageEstimate` in `src/lib/listing-trust.ts` — the same math as the
single calculator and the offer-costs model). No database, no migration.

## Honesty rules

- **No bank data.** The module contains no bank rates, no lender names
  and no ranking. Scenarios default to neutral labels ("Scenariul A/B/…",
  user-editable), are never sorted, and none is badged as best or
  recommended. A lower monthly payment can mean a longer term and a
  higher total cost; both figures are shown.
- **Every number is a user input.** One shared property price and
  currency (EUR/RON, never converted), and per scenario (2–4): annual
  rate, term, down-payment %, one-off bank fees, upfront insurance,
  other one-off fees, monthly administration fee, monthly insurance,
  other monthly loan costs. Nothing is prefilled by this section; a
  shared link's values are whatever the link carries, and a legacy
  listing link (`pret/avans/ani/dobanda`) seeds only the price and
  scenario 1, with scenario 2 left empty.
- **Unknown ≠ 0.** An empty field is unknown and listed as such; totals
  missing inputs are labelled partial. An explicitly typed `0` is a
  known zero ("the offer confirms no such fee") and completes the line.
- **Deltas need both sides.** The difference versus the chosen baseline
  scenario (monthly total, total cost, cash to close) is only computed
  when both scenarios are complete for that metric — comparing a known
  total against a partial one would reward leaving fields blank. Total
  interest is the exception: it depends only on price/down/term/rate,
  so it is comparable whenever both mortgages are computable.
- **No silent clamping.** Out-of-range input (rate >30%, term not a
  whole 1–35 years, down >90%, negative fees) is flagged and treated as
  unknown, never adjusted into a different loan than typed.
- **Not DAE, not an offer.** The arithmetic assumes the entered rate,
  monthly fees and insurance stay constant for the whole term, with no
  early repayment. DAE/APR is not computed: it depends on each bank's
  fee timing, which this model does not encode. The page says to
  confirm every figure in the bank's written offer.

## Figures per scenario

Down payment and loan amount; cash needed at signing (down + known
one-off fees/insurance); monthly payment (principal + interest); known
monthly total (payment + known monthly fees/insurance); total interest
over the term; known cost of the credit itself (interest + known
one-off and monthly fees/insurance over the term, excluding principal);
known all-in total cost including the purchase price. Each is partial
until its inputs are complete. Monthly fees/insurance are charged for
every month of that scenario's own term, so different terms are
compared over their full durations — stated on the page.

## URL state and printing

Shareable Romanian params like the other calculators: `pret`, `moneda`,
`baza` (1-based baseline), `scenarii` (count when >2), and per scenario
`s{i}-eticheta/dobanda/ani/avans/comisioane/asigurari-initial/
alte-initial/comision-lunar/asigurare-lunara/alte-lunare`. Unknown
inputs are omitted, known zeros are kept as `=0`, invalid values parse
back as unknown. The share link anchors to `#comparatie-credite`. The
print view hides the form controls and prints the full table — inputs,
results, deltas, unknowns and assumptions — so the sheet is
self-contained.

## Limits

- Romanian page only for now; `/en/calculator` does not include the
  comparison yet.
- One price for all scenarios by design: it compares loan offers for
  the same purchase, not different properties (use the offer-costs
  calculator for acquisition costs beyond the loan itself — notary,
  land book, ANEVAR evaluation and commission are not duplicated here).
- Fixed-rate annuity assumption; variable-rate paths, annual insurance
  renewal changes and early repayment are not modelled.
