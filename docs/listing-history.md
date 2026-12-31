# Listing history timeline (Phase 61)

The public listing page shows an **Istoricul anunțului** timeline built
only from recorded timestamps (`src/lib/listing-history.ts`,
`src/components/property/listing-history-timeline.tsx`). It replaces the
price-only list that used to sit inside the price-context block, so
recorded price events appear once, in context; the price-context cell
still summarises the last recorded change.

## Recorded events shown

- **Publication** — `properties.published_at` (set by the admin publish
  action) when present. It now rides along in the extended Supabase
  select; a missing column falls back to the base select and the date
  stays honestly absent. Creation (`created_at`) is shown as its own
  event when it differs, and is never relabelled as publication.
- **Price baseline and changes** — `property_price_history` rows
  (trigger-written, Phase 5 slice 2), bounded to the most recent 50,
  with old → new price, signed percent (null across a currency switch)
  and the recorded source.
- **Administrative verification** — `verifiedAt`, only when the trust
  status is `VERIFIED`.
- **Last recorded update** — `updatedAt` when it is a distinct recorded
  moment, labelled with the explicit caveat that what changed is not
  recorded separately.

Events are newest first, with an `n=` count of recorded events and an
expand control beyond the first 10.

## Gaps stated, never reconstructed

- Status, title, description and photo changes are not recorded
  anywhere; the timeline says their absence proves nothing.
- Price changes from before price recording was activated are unknown;
  when the baseline falls outside the bounded read, the bound is stated
  instead of a guessed start.
- Unavailable price history (pre-migration / legacy) is distinguished
  from an empty read (table read, no rows for this listing).
- No verification event means no administrative verification is
  recorded — a stray `verifiedAt` without `VERIFIED` status is ignored.
- Demo listings show no timeline: fixture dates are not events.

No new table, migration or API route: the timeline reads fields the
detail payload already carries, plus `published_at` through the
existing extended-select fallback. The English listing page stays the
intentionally minimal summary that links to the full Romanian listing,
so no new i18n keys were added.
