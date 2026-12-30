# Saved-search sharing, duplicate/rename, alert modes (Phase 23)

## Inventory (before this phase)

- A saved search is `{ id, name, filters, createdAt }`
  (`src/lib/types.ts`): catalog filters only (type, zone, price range,
  rooms, transaction, featured, sort, area, search words, virtual-tour,
  drawn polygon). Stored in `localStorage`, synced to Supabase
  `saved_searches` (RLS own-rows) when signed in, deduped by
  normalized name + filters. The visit-time check snapshot (seen ids +
  prices) syncs alongside.
- Opening a search already built a catalog URL (`buildCatalogUrl`,
  Romanian params), but there was no share/copy action, no duplicate,
  no rename, and no per-search alert choice.
- Alerts: the runner (`POST /api/alerts/run`) matches account-synced
  saved searches only when `SUPABASE_SERVICE_ROLE_KEY` is set, and runs
  only when an external scheduler or an admin invokes it — there is no
  built-in cron (see `docs/alert-delivery.md`). The weekly digest is
  generated on visit / sent on request. **No daily/weekly/instant
  cadence exists**, so none is offered.

## Share link

"Distribuie linkul" (saved-searches page + panel) copies
`/proprietati?…` with the filters only (`buildSavedSearchShareUrl` in
`src/lib/saved-searches.ts`). Name, id, creation date, alert mode and
check snapshot never enter the URL; the recipient lands in the catalog
with the same filters and can save them as their own search. Filters
the catalog URL would silently alter (commute sort without its private
destination, unknown enums, fractional price/area, >20 rooms, overlong
words/zone, invalid polygon, inverted ranges) refuse to share with a
named reason instead of sending a different search. The drawn polygon
and search words are filters, so they do travel — that is the point of
sharing, and the copy toast says the link contains the filters.

## Duplicate / rename

Duplicate: fresh id/date, unique `… (copie)` name (50-char limit kept),
deep-copied filters, same alert mode, **no check snapshot** — the copy
has never been checked. Rename: validated (non-empty, ≤50, unique
case-insensitively), written locally, then pushed to the account row;
if the push fails the UI says the account keeps the old name and does
not sync (syncing would upload the renamed copy as a second search,
since identity includes the name). The save dialog now also rejects
duplicate names.

## Alert modes (honest frequencies)

Per search, exactly two (`SavedSearchAlertPreference`):

- `runner` — "La verificarea programată": may notify in-account when
  the alert runner runs. External scheduling, no guaranteed cadence;
  copy says so explicitly. Legacy searches default to this (previous
  behaviour preserved).
- `visit-only` — "Doar la vizită (manual)": the runner skips the search
  (`planSavedSearchMatches` counts `visitOnlySkipped`); new matches and
  price drops appear only on the saved-searches page.

Stored in `saved_searches.alert_preference` (migration
`20261229080000_saved_search_alert_preference.sql`, **13th in the apply
queue**, idempotent, check-constrained, default `'runner'`). Grace
until applied: client and runner select the column first and retry with
the legacy column list on a missing-column error — searches keep
syncing/matching exactly as before, preferences stay in the owner's
browser (carried across sync merges), the page shows a pending banner,
and the runner report sets
`savedSearchAlertPreferenceMigrationPending: true`. Identity dedupe
ignores the preference, so changing it can never duplicate a search.

Demo listings never notify (runner already excludes demo/unpublished)
and are not special-cased in sharing: the link is just catalog filters.
