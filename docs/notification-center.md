# Notification center (Phase 37)

Grouping, filters, mark-all-read and the preference matrix over the
existing `AlertNotification` store. No new sender was invented; every
category below was verified against a real producer.

## Senders (verified)

| Category | Kinds | Producer | Preference toggle |
| --- | --- | --- | --- |
| Alerte de preț | `price_drop`, `new_listing`, `new_match` | alert runner | `priceAlerts` / `newProperties` |
| Căutări salvate | `saved_search_new`, `saved_search_price_drop` | alert runner (service role) | `savedSearchAlerts` (new) |
| Vizionări | `viewing_request` | viewing fan-out to agents | `viewingUpdates` |
| Mesaje în dosare | `deal_message` | deal-message fan-out | `dealMessages` (new) |
| Oferte | `deal_offer` | offer fan-out | `dealOffers` (new) |
| Rezumat | `weekly_digest` | on-visit digest, user-requested email | `weeklyDigest` |

No sender exists for: newsletter, special offers, push, SMS, client
viewing confirmations, document events. There is no toggle or matrix
column for any of them (newsletter/special-offers toggles were
removed in Phase 7; the viewing toggle copy no longer promises
client confirmations). Browser-local items (`addNotification`, no
callers) are historical only and labelled "local, nesincronizat".

## Center

- Group by Europe/Bucharest day (Azi/Ieri/date, undated last) or by
  category; filter by category, unread-only, and text search
  (`src/lib/notification-center.ts`, pure + tested).
- Counts: the API returns server totals (`unread`, `total`,
  `countsByCategory` via count/groupBy) — previously `unread` counted
  only the first 50 rows. Chip/group counts are over loaded items and
  the panel states the loaded-of-total basis. Load-more pages by
  offset (limit ≤ 100).
- Mark-all-read is one `updateMany` (new D1 adapter method with real
  affected count), optionally scoped to the active category, and
  returns `{marked, unread}`. Previously a `take: 200` loop silently
  left rows unread past the cap. The panel verifies the response and
  reverts optimistic state on failure instead of fire-and-forget.
- Load failure is an error state, not a fake empty list.

## Preference matrix

Category × {notificări, email} in Profil → Preferințe, single source
`NOTIFICATION_PREFERENCE_ROWS`. Category off suppresses in-app +
email; email column (`<key>Email`) off keeps the in-app row with
`emailStatus = 'SKIPPED_OPTED_OUT'`. Email-only is not offered: the
in-app row is the dedupe record. `weeklyDigest` has no email column
(the digest is the email; its row is the receipt).

Legacy: saved-search matches were governed by `newProperties` (and
`saved_search_price_drop` was misrouted there). An absent
`savedSearchAlerts` inherits a `newProperties` opt-out until the user
sets the new toggle explicitly.

Enforcement: cross-user senders check `notification_opted_out`
RPC. Migration `20261230030000_notification_preference_matrix.sql`
(17th in queue, idempotent) extends its whitelist to the deal toggles
and email-column keys. Pre-migration grace: unknown keys answer
not-opted-out, so deal categories keep notifying exactly as before;
the profile copy states this. Remove that copy note once applied.
