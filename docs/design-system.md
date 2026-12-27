# HQS Imobiliare — design system

Bucharest editorial, not template SaaS. Tokens live in one place:
`src/app/globals.css` (`@theme` + `:root` / `.dark`). Components use semantic
classes (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`,
`border-border`, `bg-primary`, `bg-accent`, `bg-muted`) — never hardcoded
palette classes (`emerald-*`, `slate-*`, …) for decoration.

## Palette

| Role | Light | Dark |
| --- | --- | --- |
| Background (warm paper) | `#FAF6EF` | `#171410` |
| Card | `#FFFDF8` | `#211D17` |
| Ink / foreground | `#1D1A15` | `#F2ECDF` |
| Muted foreground | `#5F574B` | `#BDB2A0` |
| Border (hairline) | `#E0D6C2` | paper at 14% |
| Primary (the one accent) | `#145C3F` | `#8FC7A8` |
| Accent surface | `#E4EEE6` | `#24352B` |
| Destructive | `#B3261E` | `#F2B8B0` |

Emerald is a single restrained accent: links, active states, primary buttons,
eyebrows. It is never a gradient, wash, or glow. Key text/background pairs
pass WCAG AA in both modes (body text ≥ 14:1, muted ≥ 6.6:1).

## Typography

- **Display:** Fraunces (`font-display`, applied to `h1`/`h2` by default) —
  headlines, zone names, masthead. Italic for one accent word at most.
- **UI:** Archivo (`font-sans`) — everything else.
- Both load `latin` + `latin-ext` subsets; Romanian diacritics
  (ă â î ș ț) must never fall back to another face mid-word.
- Scale: hero `text-4xl sm:text-6xl`, page title `text-3xl sm:text-4xl`,
  section title `text-2xl sm:text-3xl`, body `text-base leading-7`,
  meta `text-sm`, footnote `text-xs`.
- Eyebrow/kicker: `.eyebrow` — 12px, semibold, uppercase, `0.14em` tracking,
  primary color.
- Prices and stats: `tabular-nums`, always.

## Shape, depth, motion

- Radius: `--radius: 0.375rem`. Cards `rounded-lg`, controls `rounded-md`,
  badges `rounded-sm`. No `rounded-2xl/3xl` surfaces.
- Hairline borders carry structure. Shadows are warm and minimal
  (`shadow-sm` max on cards; `shadow-md` only for popovers/dialogs).
- No hover lift, no image zoom beyond a subtle `scale-[1.03]`, no ambient
  float/pulse/particles, no entrance choreography. Transitions are for state
  feedback (filter, dialog, map, accordion) and respect
  `prefers-reduced-motion` globally.

## Do / don't

Do: ruled lists and ledger tables for evidence (zone index, stats, process);
information-dense listing cards (price, €/m², rooms/area/floor, zone/sector,
freshness, Demo state); flat ink panel for the closing CTA; real photography
only, with `/property-placeholder.svg` when a listing has none.

Don't: gradient text or washes, glassmorphism/`backdrop-blur` panels, dot/grid
patterns, floating blobs, glow orbs, rainbow icon chips, emoji in UI chrome,
stock imagery presented as a real property or place, invented statistics or
testimonials. Demo content stays badged; orientative figures stay labelled.

Legacy decorative class names (`glass-card`, `gradient-text`, `dots-pattern`,
…) still present in account/admin markup render as plain surfaces via a
compatibility block at the end of `globals.css`. Do not use them in new code.
