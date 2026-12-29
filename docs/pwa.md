# PWA

Installable shell, conservative offline behavior (Phase 8 slice 2).

- Manifest: `src/app/manifest.ts` (ro, standalone, paper theme).
- Icons: rendered at runtime (`next/og` ImageResponse) from the
  existing `public/logo.svg` mark geometry in `src/lib/app-icon.ts`
  via `src/lib/app-icon-image.tsx` — no committed PNG binaries (the
  push path is UTF-8-only). Favicon/apple-touch come from the
  `src/app/icon.tsx` / `apple-icon.tsx` conventions; manifest icons
  are route handlers at the unchanged `/icons/icon-192.png`,
  `/icons/icon-512.png`, `/icons/icon-maskable-512.png` (plus
  `/icons/apple-touch-icon.png`) URLs under `src/app/icons/`. After a
  logo change, edit the geometry in `src/lib/app-icon.ts` and bump
  `SW_VERSION` so precached icons refresh.
- Service worker: `public/sw.js`, policy in `src/lib/pwa.ts`
  (test asserts they agree).
  - Static assets (`/_next/static/`, icons, fonts, images): cache-first.
  - Navigations: network-first, `/offline` fallback. No page HTML is
    cached, so listings/prices are never served stale.
  - Never cached/intercepted for caching: `/api/`, `/cont`, `/admin`,
    `/login`, non-GET, cross-origin.
  - Versioned cache (`hqs-static-v1`); bump `SW_VERSION` in both
    `src/lib/pwa.ts` and `public/sw.js` when the precache list changes.
    Old caches are deleted on activate.
- Registration/install/update UI: `src/components/pwa-manager.tsx`,
  production only. Install banner only on a real
  `beforeinstallprompt`, dismissible permanently; update banner only
  when a worker is waiting, applied on user click (no surprise reload).

Not provided, deliberately: offline browsing of listings, background
sync, push notifications (no push backend exists — do not fake it).
