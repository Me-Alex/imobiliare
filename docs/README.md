# Documentation index

Start with the root [`README.md`](../README.md) for setup, quality checks,
authentication and deployment. The documents below are the durable
references; if code and a document disagree, that is a bug in one of them.
Every `docs/*.md` file is indexed below (guard-tested since the Phase 50
sweep, re-verified in the Phase 60 and Phase 70 sweeps). Phases 51–59
added no new `docs/*.md` files (documented in module headers/UI copy;
two-destination commute (58) updated `commute.md`). Phases 61–69 added
`listing-history.md` (61), `duplicate-detection.md` (62),
`lead-routing.md` (63), `viewing-reminders.md` (64), `rent-index.md`
(65), `energy-cost-transparency.md` (66), `performance.md` bundle
budgets (68) and `data-export-gdpr.md` (69); keyboard shortcuts (67)
updated `accessibility.md`.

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
- [`commute.md`](commute.md) — driving-time commute to one or two
  destinations (Phase 58, driving-only, one OSRM table call); production
  needs a self-hosted/commercial `OSRM_API_URL`.
- [`pwa.md`](pwa.md) — conservative PWA scope and limits.
- [`performance.md`](performance.md) — lazy-loading rules and route bundle budgets.
- [`data-export-gdpr.md`](data-export-gdpr.md) — own-data JSON export
  with honest manifest, deletion-request-only flow, 29th migration
  (Phase 69).
- [`content-guides.md`](content-guides.md) — editorial guides hub
  (`/ghiduri`, `/en/guides`): general-information rules, no invented
  figures, RO/EN parity.
- [`observability.md`](observability.md) — health probe, privacy-safe
  client error aggregate, external uptime monitor setup (Phase 29).
- [`accessibility.md`](accessibility.md) — keyboard map alternative,
  form error summaries, reduced-data mode (Phase 28); keyboard
  shortcuts help + focus-order audit (Phase 67).

## Product / UX notes

- [`map-depth.md`](map-depth.md) — catalog map radius bands + heat layer,
  computed from loaded listings only (Phase 22).
- [`saved-search-sharing.md`](saved-search-sharing.md) — share links
  (filters only), duplicate/rename, two honest alert modes (Phase 23).
- [`viewing-day-planner.md`](viewing-day-planner.md) — per-day viewing
  plan, gap/overlap flags, `.ics` export; distance ≠ travel time
  (Phase 24).
- [`viewing-reminders.md`](viewing-reminders.md) — on-open reminder
  list (7-day horizon) + `.ics` VALARMs; no scheduler, the user's
  calendar app does the reminding (Phase 64).
- [`offer-workflow.md`](offer-workflow.md) — structured offer terms,
  expiry, counter chain over `property_offers` (Phase 25).
- [`agent-crm.md`](agent-crm.md) — lead pipeline board + follow-up
  discipline over Supabase `leads`/`crm_follow_ups` (Phase 26).
- [`lead-routing.md`](lead-routing.md) — configurable lead routing
  rules (ordered zone/source/score rules, strategies, capacity),
  per-decision audit with explicit unassigned reasons, pre-migration
  grace (Phase 63).
- [`projects.md`](projects.md) — declared project/building/developer
  fields and `/proiecte` grouping of real listings (Phase 31).
- [`price-index.md`](price-index.md) — zone price index over time from
  recorded price changes only, n= per point, gaps stated (Phase 32).
- [`rent-index.md`](rent-index.md) — `/indice-chirii`: platform recorded
  rent series (Phase 32 engine pooled) with gap summary, kept separate
  from the current asking-rent snapshot; deposit/advance separate
  (Phase 65).
- [`energy-cost-transparency.md`](energy-cost-transparency.md) —
  `/transparenta-costuri`: declared energy class/certificate, monthly
  costs and commission aggregates with coverage denominators and
  unknowns counted; declared apart from verified (Phase 66).
- [`mortgage-comparison.md`](mortgage-comparison.md) — side-by-side
  user-entered mortgage scenarios, unknown fees stay unknown, deltas
  only when both sides complete (Phase 33).
- [`shortlist-sharing.md`](shortlist-sharing.md) — read-only shortlist
  share link (ids + public title only, private notes never travel),
  browser-local comments labelled as unsynced (Phase 34).
- [`agent-availability.md`](agent-availability.md) — recurring
  exceptions, buffer enforcement around bookings, explicit
  Europe/Bucharest labels, token-guarded read-only .ics feed
  (hash-only storage, revocable, pull not sync) (Phase 35).
- [`listing-history.md`](listing-history.md) — public listing history
  timeline from recorded changes only (publication/creation, recorded
  price rows, verification, last update with unknown cause), gaps
  stated, demo excluded (Phase 61).
- [`duplicate-detection.md`](duplicate-detection.md) — duplicate
  detection depth: canonical photo-identity + exact blur-placeholder
  fingerprints (explicitly not perceptual hashing), 3+ clusters,
  advisory merge suggestions with field plan, no auto-merge (Phase 62).
- [`listing-import-export.md`](listing-import-export.md) — own-listings
  CSV export (demo-suspect labelled, formula-injection escaped) and
  dry-run-first CSV import through the existing publish insert,
  per-row results, duplicates skipped (Phase 36).
- [`notification-center.md`](notification-center.md) — day/type
  grouping, filters, verified mark-all-read, preference matrix wired
  only to verified senders (Phase 37).
- [`alerts-digest-i18n.md`](alerts-digest-i18n.md) — English
  alert/digest UI + sender copy, account-stored locale, dictionary
  parity, Romanian listing content labelled (Phase 38).
- [`admin-audit-log.md`](admin-audit-log.md) — admin audit viewer over
  the two real audit tables, exact-count pagination, injection-safe
  CSV export, allowlisted details, coverage gaps stated (Phase 39).
- [`valuation.md`](valuation.md) — comparable-based valuation:
  dispersion + empirical bands (not confidence intervals), sensitivity
  table with n=/deltas, CSV/text report export, demo excluded and
  counted, insufficient-data state (Phases 7 + 41).
- [`zone-comparison.md`](zone-comparison.md) — side-by-side comparison
  of 2–4 zones on `/zone?compara=…`: computed medians/deltas with n=
  on both sides, IQR-overlap and weak-basis flags, OSM counts with
  basis, no ranking, demo excluded/labelled (Phase 42).
- [`listing-quality-coach.md`](listing-quality-coach.md) — owner
  fix-it flow over the 11-criterion quality rubric: grouped progress,
  ordered repairs with real evidence and edit-dialog deep links,
  photo checklist (unknowns excluded, never assumed), amenities made
  reachable, map-pin scoring fixed, demo labelled/excluded (Phase 43).
- [`tenant-profile.md`](tenant-profile.md) — renter application
  profile, private by default, field-level opt-in share link
  (hash-stored token, expiry/revoke/rotate), email/phone only when
  explicitly ticked, self-declared with no verification or score
  (Phase 44).
- [`rent-ledger.md`](rent-ledger.md) — manual landlord rent ledger
  (due/received/expenses/deposits), on-open due list, landlord-driven
  .ics + copyable reminder text, CSV export; no payment processing,
  no scheduler, nothing sent by HQS (Phase 45).
- [`deal-milestones.md`](deal-milestones.md) — configurable deal
  milestone templates on the case file (anchor + editable offsets),
  done only from a dosar record or a labelled manual confirmation,
  on-open due list, user-driven .ics + copyable reminder text;
  no scheduler, nothing sent by HQS (Phase 46).
- [`market-report.md`](market-report.md) — monthly market report
  generator on `/raport-piata?luna=YYYY-MM` from recorded price changes
  only: in-month direction/median change, zone index point, labelled
  generation snapshot, gaps stated, print/PDF via browser, CSV/text
  export; not an archived edition (Phase 47).
- [`agent-api.md`](agent-api.md) — agent API keys (hash-only, scoped,
  expiring, revocable, shown once) + signed webhooks (SSRF guards,
  real one-attempt test ping; automatic event dispatch not active
  yet, residuals stated) (Phase 48).
- [`mobile-ux.md`](mobile-ux.md) — mobile bottom navigation, discrete
  gallery swipe, sticky property actions, reduced-data gallery policy
  (Phase 49).
- [`account-single-entry.md`](account-single-entry.md),
  [`account-simplification.md`](account-simplification.md),
  [`account-process-reconstruction.md`](account-process-reconstruction.md) —
  account information architecture and the viewing → transaction journey.
- [`document-drafting-review.md`](document-drafting-review.md) — document
  drafting review rounds (not legal certification).
- [`ui-review-progress.md`](ui-review-progress.md) — UI review log.
