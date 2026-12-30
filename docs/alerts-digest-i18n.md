# Search alerts + digest in English (Phase 38)

English for the alert/digest surfaces only, on top of the Phase 9/10/27
public-chrome dictionary (`src/lib/i18n.ts`, Romanian source of truth).

## Locale preference — where it lives

- **Account-stored, not browser-stored**:
  `profiles.display_preferences.locale` (`'ro' | 'en'`, absent = `'ro'`),
  chosen in Profil → Preferințe. Server senders cannot read browser
  storage, so a browser-only preference could never drive email copy.
- The profile UI states this, plus the scope: alert panels, new
  notifications, and alert/digest emails. The rest of the platform
  stays Romanian apart from the public `/en` pages.
- Signed-out surfaces stay Romanian (no account, no preference).
- Only an explicit stored `'en'` opts into English; absent/malformed
  values degrade to Romanian (`normalizeLocale` /
  `localeFromDisplayPreferences`, tested).

## What is translated

| Surface | Where |
| --- | --- |
| Price-alerts panel (form, list, toasts) | `price-alerts-panel.tsx` via dictionary |
| Saved-searches panel chrome | `saved-searches-panel.tsx` via dictionary |
| Notifications panel (header, categories, filters, grouping, digest section, errors) | `notifications-panel.tsx`, `notification-center.ts` |
| Profile notification matrix (labels/descriptions, chrome) | `notification-preferences.ts` (`labelEn`/`descriptionEn`, parity-tested) |
| Price-alert notification + email copy | `alertNotificationCopy(match, locale)` + runner body |
| Saved-search notification + email copy | `savedSearchNotificationCopy(match, locale)` + runner body |
| Digest summary + email (subject/body/links) | `digestSummaryLine` / `digestEmailCopy(..., locale)`; API payload states `locale` + `localeSource: 'account'` |

English emails link to `/en/properties/<slug>`; Romanian to
`/proprietati/<slug>`. Number/date formatting follows the locale
(en-GB / ro-RO, Europe/Bucharest for digest dates).

## What is NOT translated (stated, not hidden)

- **Listing content** — titles, descriptions, zone names stay Romanian
  as published. English alert/saved-search copy labels this
  ("The listing title is in Romanian, as published; it is not
  machine-translated."); the digest email carries the same note.
  No machine-translation claim is made anywhere.
- **Previously recorded notifications** keep their creation language;
  a digest over older rows mixes languages and the email says so.
- Saved-search criteria descriptions (`describeSavedSearch`) and the
  per-search actions (share/duplicate/rename/alert preference) remain
  Romanian, as do the viewing/deal fan-out senders' copy and the rest
  of the account app.

## Sender locale resolution + migration

- Saved searches: service-role profile read now also selects
  `display_preferences` — English works with no new migration.
- Digest: caller's own profile row (RLS) — same.
- Price alerts: cross-user without a service role, so the runner calls
  the security-definer RPC `notification_locale(email)`
  (migration `20261230040000_notification_locale.sql`, **18th** in the
  manual queue, idempotent `create or replace`, returns only
  `'en'|'ro'`). **Grace:** until it is applied the RPC is missing and
  price-alert copy stays Romanian — the previous behaviour. The
  profile UI states exactly this.
- No new column: `display_preferences` jsonb already exists.

## Parity guarantees (tests)

- Dictionary: EN keys exactly match RO keys; no empty strings;
  `{placeholder}` slots match per key; identical-string allowlist is
  explicit (Calculator/Email spelling, placeholder-only template).
- Preference rows: every `labelEn`/`descriptionEn` non-empty and
  different from Romanian.
- Copy: EN alert/saved-search/digest tests assert Romanian listing
  titles are preserved and labelled, `/en` links, and that Romanian
  remains the default.
- RPC helper: explicit `'en'` only; missing/throwing RPC → Romanian.
