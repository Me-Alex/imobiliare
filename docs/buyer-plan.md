# Buyer plan (Phase 92)

One saved plan combining the three existing buyer calculations, on
`/calculator-ipotecar#plan-cumparator`:

- budget / prequalification arithmetic (`src/lib/prequalification.ts`,
  Phase 15): income, existing obligations, cash available, user-chosen
  debt threshold, arithmetic max price, stress scenarios upstream;
- offer & total acquisition costs (`src/lib/offer-costs.ts`, Phase 9):
  asking/offer price, commission, notary, land book, ANEVAR evaluation,
  bank fees, upfront insurance, other costs;
- monthly ownership costs: example mortgage payment + declared
  maintenance/utilities, insurance, other monthly costs.

`src/lib/buyer-plan.ts` adds no new financial model — only the shared
input shape (one currency, one example rate/term, the same effective
price on both sides) and three cross-checks:

1. **Cash check** — cash available vs known cash-to-close (down payment
   + known fees). A shortfall is "at least" that much; a surplus is
   claimable only when no upfront cost is unknown.
2. **Price vs arithmetic max** — modelled price against the
   prequalification max price, delta shown, null while either is
   unknown.
3. **Monthly vs budget** — known monthly total against the monthly
   payment budget at the user's threshold, flagged partial while any
   monthly cost is unknown.

## Honesty rules

- Bank-agnostic planning, not a pre-approval; threshold/rate/term are
  editable examples, never bank criteria or current pricing
  (`BUYER_PLAN_DISCLAIMER`, rendered in the panel and the printout).
- Empty = unknown, never 0. Each section reports
  complete/partial/unknown; partial totals are labelled and every
  unknown is listed by name.
- One currency for the whole plan; no conversion is invented.
- **Browser-local save only** (explicit button, `pm-buyer-plan`),
  following the Phase 15 saved-plan pattern: the plan contains income
  figures, so it never leaves the device. No database table and no
  migration — deliberately, since a server copy would need an
  account/consent design the owner has not asked for. Stored values are
  range-validated on load through the two modules' existing param
  parsers; invalid values come back unknown.
- Printable plain-text summary keeps the partial labels and unknowns.

Tests: `src/lib/buyer-plan.test.ts` (empty plan, complete plan,
partial-surplus refusal, at-least shortfall, price-vs-max both ways,
monthly partial, saved-plan validation/rejection).
