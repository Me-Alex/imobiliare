# Editorial content guides (Phase 27)

Routes: `/ghiduri` + `/ghiduri/[slug]` (Romanian) and `/en/guides` +
`/en/guides/[slug]` (English), statically generated from
`src/lib/guides.ts`. Five guides: buying process, acquisition costs,
choosing a zone, renting, selling. Slugs differ per locale; hreflang
pairs and the language switcher resolve through `GUIDE_ROUTE_PAIRS`
in `src/lib/i18n.ts`.

Before this phase there was no guides hub: the FAQ accordion lives on
`/despre-noi#intrebari` and `/servicii` sells owner presentation
packages. The hub links to the FAQ instead of duplicating it, and the
selling guide links to `/servicii`.

## Editorial rules (enforced by `src/lib/guides.test.ts`)

- General information only. Every hub and article renders the
  dictionary disclaimer: not legal, tax or financial advice; verify
  steps, documents and costs with the notary, bank, lawyer or
  accountant for the specific case.
- No invented statistics, fees, percentages, amounts or durations.
  Costs are named as categories to confirm in writing with the
  provider; the calculator guide explains the empty-by-default,
  partial-total behaviour instead of quoting figures.
- Romanian and English carry the same structure (same section count
  per guide) and are written as parallel editorial copy, not claimed
  as machine translation. Listing content remains Romanian elsewhere.
- Tool links point only at real routes (calculator, valuation,
  zones, catalog, services, sibling guides). The English selling
  guide links to the Romanian valuation tool and says so.
- Structured data: `Article` JSON-LD per guide (`articleJsonLd` in
  `src/lib/seo.ts`) with the real first-publication date, no image,
  no rating; `CollectionPage`/`ItemList` on the hub. All twelve URLs
  are in the sitemap static routes, asserted against the guide data.

## Adding a guide

Add the entry to `GUIDES` with both locales and the same section
count, add both paths to `STATIC_ROUTES` in `src/lib/seo.ts`, and the
tests will verify parity, links, hreflang counterparts and sitemap
coverage. Do not add quantified claims without a real, citable source
reviewed for the purpose.
