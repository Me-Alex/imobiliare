# Accessibility (Phase 28, round 2)

Pre-existing: skip link, global `prefers-reduced-motion` neutralization,
icon-button accessible-name inventory test, design-token contrast tests
(`src/lib/contrast.ts`), keyboard-focusable map pins with text legends
for radius bands/heat (Phase 22), per-field `aria-invalid`/
`aria-describedby` via `src/components/ui/form.tsx`.

Added in Phase 28:

- **Keyboard map alternative** (`map-list-alternative.tsx`, pure logic
  in `src/lib/accessibility.ts`): under the catalog map, a native
  `<details>` list of the same properties with zone filter (the
  catalog's own filter), diacritic-insensitive search, selection
  (same highlight/scroll as a pin), details links, and radius
  centring on a listing — the keyboard equivalent of clicking a
  radius centre. Freehand polygon drawing remains pointer-only and
  is labelled as such; the list is not claimed to replace it.
- **Form error summary** (`form-error-summary.tsx`): after a failed
  submit the summary takes focus (`role="alert"`, `tabIndex=-1`) and
  each entry moves focus to its field. Wired into the contact dialog
  (react-hook-form `shouldFocusError: false` so focus is not stolen
  by the first field) and the login/signup form, which previously
  relied on native validity bubbles with no field linkage; it now
  has per-field messages plus `aria-invalid`/`aria-describedby`.
- **Reduced-data mode** (`use-reduced-data.ts`): manual footer toggle
  ("Date reduse", `aria-pressed`, stored in this browser only) wins;
  otherwise `navigator.connection.saveData` enables it where the
  browser exposes it, and the source is named in the UI. Effects:
  catalog card photos are not requested (labelled placeholder
  instead) and map background tiles are not requested until
  "Încarcă fundalul hărții" is pressed in that view; pins and the
  list keep working. No measured saving is claimed. First-paint
  server-rendered images may already be fetched before hydration;
  the mode governs client-side rendering after that.
- **Audit fixes**: contact privacy checkbox gained an accessible
  name (`aria-describedby` alone is not a name); location-picker
  result buttons gained a visible focus ring (was outline-none +
  background change only); map pin/cluster/Demo-badge/popup text
  colors are now pinned to WCAG AA ≥ 4.5:1 by test using the
  existing contrast helpers.

Not done / not claimed: no full WCAG audit or screen-reader pass was
performed; gallery/detail photos are not yet covered by reduced-data;
polygon drawing has no keyboard equivalent.

## Phase 67 — keyboard shortcuts + focus order (round 3)

- **Shortcuts help** (`keyboard-shortcuts.tsx`, registry in
  `src/lib/keyboard-shortcuts.ts`): the dialog renders the same
  registry the global handler matches against, so help and behaviour
  cannot drift. Global single keys: `?` help, `/` search field (when
  the page has one; otherwise the key is left to the browser),
  `H`/`P`/`Z`/`F` navigation (focus lands on the main landmark).
  They never fire while typing (input/textarea/select/
  contentEditable/textbox/combobox/slider/spinbutton), with
  Ctrl/Meta/Alt, on key repeat/IME composition, or while a dialog,
  menu or listbox is open. They can be disabled entirely in the help
  dialog (persisted in this browser only); the footer button
  "Scurtături de tastatură" still opens the help. Context shortcuts
  listed (lightbox/gallery arrows + Esc, home-search suggestions,
  dialog Esc, Leaflet map arrows/zoom) are the ones those components
  already implement — verified in code, not aspirational.
- **Focus-order fixes**: catalog split view no longer swaps list/map
  visual order against DOM order on mobile; dialog/form footers no
  longer use `flex-col-reverse` (mobile visual order now matches tab
  order); cookie banner moved early in DOM order (after the skip
  link) instead of after the footer; notifications desktop popover
  is a labelled dialog that takes focus on open and restores it to
  the opener on close; back-to-top (floating + footer) moves focus
  to `#main-content` instead of dropping it when the button
  unmounts; property-detail gallery no longer nests buttons inside a
  focusable `role="button"` wrapper (expand button is the keyboard
  path); visible focus rings added where focus was invisible
  (document-preview editable fields, tabs content, form-section
  targets, gallery dots/thumbnails/expand).
- **Guard tests**: no positive `tabindex`, no order/reverse
  utilities, no `focus:ring-0`, skip-link ordering in the shell
  (`focus-order-inventory.test.ts`); registry uniqueness, help/
  handler parity and all shortcut guards (`keyboard-shortcuts.test.ts`).

Not done / not claimed: this was a static audit — no browser,
screen-reader or 200%-zoom verification was performed in the
sandbox. Fixed-position chrome (mobile bottom nav, chat launcher)
still sits late in tab order by design (it duplicates header
navigation); standalone non-platform routes (e.g. `/en/*`, guides)
do not mount the global shortcuts.
