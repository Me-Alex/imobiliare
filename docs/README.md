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

## Product / UX notes

- [`account-single-entry.md`](account-single-entry.md),
  [`account-simplification.md`](account-simplification.md),
  [`account-process-reconstruction.md`](account-process-reconstruction.md) —
  account information architecture and the viewing → transaction journey.
- [`document-drafting-review.md`](document-drafting-review.md) — document
  drafting review rounds (not legal certification).
- [`ui-review-progress.md`](ui-review-progress.md) — UI review log.
