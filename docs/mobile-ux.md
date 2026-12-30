# Mobile UX (Phase 49)

Bottom navigation, gallery swipe, sticky property actions and
reduced-data respect on small screens. Pure decisions live in
`src/lib/mobile-ux.ts` (unit-tested); components only render them.

## What existed before (inventory)

- Header nav is desktop-only (`lg+`); below that, navigation was the
  hamburger sheet. Account pages also have the sticky workspace nav.
- The inline property gallery had buttons + thumbnails but no swipe.
  The lightbox had a swipe, but it also fired on mostly-vertical
  movement and while zoomed, preloaded neighbours unconditionally,
  and loaded every thumbnail.
- The property page already had a fixed mobile action bar
  (schedule + message), without safe-area padding or a favourite
  toggle.
- Reduced-data mode (Phase 28: manual toggle wins, otherwise
  Save-Data) already skipped property-card photos and map tiles, but
  not gallery photos.

## Bottom navigation

- Five destinations below `lg`: Acasă, Proprietăți, Favorite (with
  count badge), Zone, Cont (dashboard when signed in, login
  otherwise). Real links with `aria-current`, 56px targets,
  safe-area bottom padding, distinct landmark label
  ("Navigare mobilă principală") from the hamburger sheet's nav.
- Hidden on `lg+` so it never duplicates the desktop header nav.
- Hidden where another surface owns the bottom edge: the property
  page (sticky action bar), add-property (the form's own sticky
  bar) and login (focused flow).
- Page content gets matching bottom padding so the bar never covers
  the footer end. Chat launcher, back-to-top, cookie/PWA prompts,
  compare tray and toasts sit above the bar/sticky actions below
  `lg`; desktop offsets are unchanged.

## Gallery swipe

- Inline gallery and lightbox share one discrete swipe resolver:
  release past 48px horizontally, with horizontal travel dominating
  vertical, so page scrolling never flips a photo. Swipe left =
  next, right = previous. This is a threshold gesture only — no
  drag-follow, momentum or pinch is implemented or claimed.
- Buttons, thumbnails and arrow keys remain; the inline gallery
  announces "Fotografia X din Y" via a polite live region.
  `touch-pan-y` keeps vertical scrolling native. In the lightbox,
  swiping while zoomed no longer changes the photo.

## Sticky property actions

- Schedule viewing, message agent and favourite toggle
  (`aria-pressed`) in a labelled region, safe-area padded; price +
  zone summary appears from `sm` up where it fits without crowding
  the actions. Content bottom padding accounts for the bar height
  plus the safe-area inset.

## Reduced-data respect

- Inline gallery: the hero photo is not requested until the user
  taps "Încarcă fotografiile"; before the preference is read, the
  placeholder frame renders so a Save-Data browser cannot request
  the photo first. Thumbnails render as numbered buttons (no image
  requests) until photos are loaded; selecting one is an explicit
  request for that photo.
- Lightbox: opening it is explicit, so the current photo loads, but
  neighbour preloads are skipped and thumbnails are numbered
  buttons in reduced-data mode.
- No saving is measured or claimed; the mode only stops this app
  from requesting photos until asked (same honesty rule as
  Phase 28).

## Accessibility

- Focus-visible rings on bottom-nav links, gallery controls and
  lightbox thumbnails/close; 44px+ touch targets throughout.
- Reduced motion: the global `prefers-reduced-motion` rule already
  neutralises CSS animation/transition; JS smooth scrolling
  (lightbox thumbnail strip, back-to-top) now checks the media
  query explicitly.

## Not done / residuals

- No drag-follow carousel, pinch zoom (double-click/tap zoom in the
  lightbox is unchanged), or pull-to-refresh.
- The bottom nav is not shown on the standalone property route
  because the sticky action bar owns that page's bottom edge.
- No migration: this phase is client-only.
