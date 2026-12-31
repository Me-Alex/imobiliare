# SEO on real inventory (Phase 95)

## Audit

Already guarded before this phase: zone+type pages (Phase 18, n≥3 real
listings for sitemap/index/internal links, hreflang RO/EN via
`zoneTypeMetadata`), project pages (Phase 31, n≥3 sitemap floor +
noindex below it), demo listings/zones excluded from sitemap and
JSON-LD, guide route pairs in the sitemap pinned by `guides.test.ts`,
hreflang (`languageAlternates`, x-default = Romanian) on home,
properties, zones index/detail, calculator and guides.

Gap found: **plain zone detail pages** (`/zone/[slug]`,
`/en/zones/[slug]`) were indexable and sitemap-listed with zero real
listings — thin pages — and no surface linked zones/projects/guides
based on actual inventory. The RO unknown-zone metadata fallback also
lacked a noindex.

## Changes

- `src/lib/internal-linking.ts`: `MIN_ZONE_INDEX_LISTINGS = 3` (same
  floor as zone+type/project), real-listing counts per zone (published,
  non-demo, slug-deduped), `zoneIndexable`, `qualifyingZones` (with
  record `lastModified`), and `buildInternalLinks`.
- **Sitemap**: zone URLs (RO + EN) only for qualifying zones
  (`src/app/sitemap.ts` filters through `qualifyingZones`).
- **Thin-page guard**: RO and EN zone pages render `noindex, follow`
  below the floor (reachable for visitors, like thin projects);
  unknown zone is `noindex, follow: false` on both locales.
- **Internal linking**: RO/EN zone pages render
  `InternalLinksSection` — zones, projects and guides linked only
  where ≥3 real listings back them (sale guides need real sale
  listings, the renting guide real rentals, the zones guide a
  qualifying zone), each link labelled with its real n=. A demo
  catalogue backs nothing and renders no link list. The current zone
  is excluded from its own list.

No invented content or statistics: counts are the real deduped
published inventory behind each page, and the section states the rule.

Tests: `src/lib/internal-linking.test.ts` (floor, dedupe/exclusions,
qualifying + lastModified, sitemap inclusion/exclusion, backed links
only, demo-empty, sitemap/zone-page wiring guards, hreflang pairing).
