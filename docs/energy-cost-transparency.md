# Energy / cost transparency (Phase 66)

`/transparenta-costuri` aggregates ONLY the declared Phase 5 trust
fields — energy class, energy certificate number/expiry, monthly costs
(întreținere + utilități) and commission — across published non-demo
listings, platform-wide and as per-zone coverage rows. It is built by
`src/lib/energy-cost-transparency.ts` (pure aggregation) and
`src/components/energy-cost/energy-cost-page.tsx`, following the
Phase 65 rent-index pattern (bounded catalogue scan of 500, stated on
the page; no API route, no migration).

Honesty rules:

- Every figure carries n= and its coverage denominator; unknown/missing
  values are counted against that denominator and shown, never imputed,
  estimated, inferred from description text, or treated as 0 (a declared
  monthly cost of 0 and a declared "fără comision" are real answers and
  count as declared).
- Declared is not verified: administrative verification is per listing
  (`VERIFIED` status plus a verified-at date), reported as its own line
  and as "verified among declared" counts — never as per-field checks.
- Energy distribution is counts per class A–G (invalid values counted
  separately, excluded); shares and medians are hidden below n=3 while
  the counts stay visible.
- Certificates: expired expiry dates count as expired, never valid;
  missing expiry is unknown, unparseable expiry is invalid, and a
  certificate number without a declared class is counted as such.
- Monthly costs and fixed commissions are grouped per declared currency
  and never mixed or converted; amounts without a currency are counted
  and enter no median; negative/non-finite amounts are invalid.
  Commission percent and fixed sums are separate figures; a declared
  type without a usable value counts as unknown.
- Demo and unpublished listings never enter a figure and are counted;
  zone-less listings count platform-wide (stated) but in no zone row.
- No energy-cost saving is claimed and no benchmark is invented: a
  better declared class is reported as a declared class, nothing more.
