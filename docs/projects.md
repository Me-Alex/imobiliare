# Projects / new-buildings (Phase 31)

`/proiecte` and `/proiecte/[slug]` group real published listings that
declare the same residential project. Before this phase the platform
had **no building, project or developer field anywhere** (Supabase
`properties`, Prisma `Property`, the public `Property` shape) — only
`yearBuilt`. Project pages therefore could not be derived from existing
data without inventing projects from titles/descriptions, which this
platform does not do.

## Declared fields

Publishers may opt in via the listing trust editor (same write path,
`PATCH /api/properties/trust`, validation in `src/lib/trust-fields.ts`):

- `projectName` (`project_name`, ≤120 chars) — the ansamblu/project.
- `buildingName` (`building_name`, ≤80) — building/phase; requires a
  project name (an orphan building label cannot be grouped honestly).
- `developerName` (`developer_name`, ≤120) — may be declared alone.

Null = not declared. Nothing is inferred from title, description,
address or year built. Declared values are "declarat" on the listing
checklist; "Verificat" still requires the admin trust review, and
editing these fields resets that review (trigger in the migration).

Migration: `supabase/migrations/20261230010000_project_developer_fields.sql`
— **15th in the apply queue**, after `20261229090000_offer_terms_expiry.sql`.
Idempotent. Pre-migration grace: trust selects fall back to the base
shape (project fields honestly absent, `/proiecte` shows its empty
state) and trust writes answer 503. Apply the queued migrations
together.

## Grouping and figures (`src/lib/projects.ts`)

- Group key: normalized declared project name + city (same-named
  projects in different cities never merge; slug collisions get a city
  suffix). Display name is the most frequent declared spelling.
- Demo listings never form/join a group and never enter a figure; a
  demo catalogue yields no groups. Unpublished listings are excluded.
- Developers/buildings/zones are listed with counts (n=); conflicting
  developer declarations are all shown, never silently resolved.
- Sale and rent are never mixed; medians need n≥3 usable listings
  (EUR, price > 0; €/m² also area > 0). Below the floor the page shows
  an explicit insufficient-sample state with the n=.
- Year-built range shows only over listings that publish one, with n=.
- Groups are computed over the published catalogue loaded for the page
  (first 500, same bound as zones/agents) — counts say so in the
  detail-page footnote.
- Sitemap: `/proiecte` is static; detail URLs only for groups with
  n≥3 real listings. Thinner groups are reachable but `noindex`.
- A slug with no declaring listing 404s — no project shell is rendered
  for a name nobody declared.

There is no English `/en/projects` yet; the Romanian pages are the
canonical surface until a translated foundation slice covers them.
