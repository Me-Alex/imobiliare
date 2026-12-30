# Documentation index

Start with the root [`README.md`](../README.md) for setup, quality checks,
authentication and deployment. The documents below are the durable
references; if code and a document disagree, that is a bug in one of them.

## Canonical references

- [`data-model.md`](data-model.md) — which store (Supabase / D1 / SQLite /
  demo) is canonical per domain, incl. agent reviews and the weekly digest.
- [`environment.md`](environment.md) — every environment variable the code
  reads (names only), build-time vs runtime.
- [`design-system.md`](design-system.md) — tokens, typography, component rules.

## Launch runbooks (manual steps, not code)

- [`legal-launch.md`](legal-launch.md) — real legal text/facts still needed
  for `/termeni` and `/confidentialitate` (labelled, `noindex` until done).
- [`demo-cleanup.md`](demo-cleanup.md) — removing/flagging demo rows seeded
  in the real database before calling the site public.
- [`listing-photo-standards.md`](listing-photo-standards.md) — photo quality
  bar for real listings.
- [`alert-delivery.md`](alert-delivery.md) — alert runner, email provider,
  scheduler, saved-search matching, weekly digest semantics.
- [`signing-provider.md`](signing-provider.md) — eIDAS signing vendor choice
  (still open; signing is SIMPLE-only until then).
- [`commute.md`](commute.md) — driving-time commute; production needs a
  self-hosted/commercial `OSRM_API_URL`.
- [`pwa.md`](pwa.md) — conservative PWA scope and limits.
- [`content-guides.md`](content-guides.md) — editorial guides hub
  (`/ghiduri`, `/en/guides`): general-information rules, no invented
  figures, RO/EN parity.
- [`observability.md`](observability.md) — health probe, privacy-safe
  client error aggregate, external uptime monitor setup (Phase 29).
- [`accessibility.md`](accessibility.md) — keyboard map alternative,
  form error summaries, reduced-data mode (Phase 28).

## Product / UX notes

- [`map-depth.md`](map-depth.md) — catalog map radius bands + heat layer,
  computed from loaded listings only (Phase 22).
- [`saved-search-sharing.md`](saved-search-sharing.md) — share links
  (filters only), duplicate/rename, two honest alert modes (Phase 23).
- [`viewing-day-planner.md`](viewing-day-planner.md) — per-day viewing
  plan, gap/overlap flags, `.ics` export; distance ≠ travel time
  (Phase 24).
- [`offer-workflow.md`](offer-workflow.md) — structured offer terms,
  expiry, counter chain over `property_offers` (Phase 25).
- [`agent-crm.md`](agent-crm.md) — lead pipeline board + follow-up
  discipline over Supabase `leads`/`crm_follow_ups` (Phase 26).

- [`account-single-entry.md`](account-single-entry.md),
  [`account-simplification.md`](account-simplification.md),
  [`account-process-reconstruction.md`](account-process-reconstruction.md) —
  account information architecture and the viewing → transaction journey.
- [`document-drafting-review.md`](document-drafting-review.md) — document
  drafting review rounds (not legal certification).
- [`ui-review-progress.md`](ui-review-progress.md) — UI review log.
