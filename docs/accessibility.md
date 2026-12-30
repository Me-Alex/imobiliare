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
