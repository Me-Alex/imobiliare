# Performance and bundle budgets

Heavy code loads on demand, never with the shell:

- `pdf-lib`/`@pdf-lib/fontkit`: dynamic import at generation time only.
- `recharts`: confined to market analytics + `ui/chart`, dynamically loaded.
- `leaflet`: type-only static imports, dynamic `import('leaflet')` for JS.
- Contact dialog (`zod` + `react-hook-form`): dynamic and mounted only
  after the visitor first opens it (agent profile, property page, shell).
- Admin section panels: dynamic; inactive admin tabs unmount, so a panel
  chunk is fetched only when its tab opens.
- Document dialogs and the vault panel: dynamic, mounted only when opened
  or selected. Virtual-tour viewer: dynamic, mounted only when opened.

These rules are pinned by `src/lib/bundle-guards.test.ts`.

## Budgets

`src/lib/bundle-budgets.json` holds route bundle budgets measured from
compiled `.next` output (route size = JS chunks referenced by the route
client-reference manifest, including lazy chunks — an upper bound on route
JS, not initial-load bytes and not a Lighthouse score). Each budget is the
measured size plus roughly 15% headroom, rounded up to the next 10 kB:
enough for normal drift, tight enough that a new heavy static import trips
it. Raise a budget only with a fresh measurement recorded in a phase report.

Check a build against the budgets:

```bash
node scripts/check-bundle-budgets.mjs
```

The script exits non-zero on any violation or when no build output exists;
it never silently passes. It is not wired into CI yet (workflow files are
edited manually); run it after a production build.

## Responsive listing images (Phase 118)

Audit: `next/image` runs `unoptimized: true` (no optimizer on the
Cloudflare Worker), so the card's `sizes` prop produced no srcset;
detail, lightbox and thumbnail surfaces served originals too.

Now `src/lib/responsive-image.ts` builds srcset/sizes per surface
(thumb 160/320, card 384–1080, hero/lightbox up to 1920) and
`FallbackImage variant=…` applies them on the card, detail hero and
thumbnails, lightbox, detail dialog, compare, favorites, owner lists
and the viewing picker. Editor/uploader previews (blob/local) and
document previews intentionally keep originals.

Honesty boundary: Supabase Storage transformations
(`/storage/v1/render/image/public/…?width=…`) depend on the project
plan/settings, which the code cannot observe. They are emitted only
when the operator sets `NEXT_PUBLIC_SUPABASE_IMAGE_TRANSFORMS=1`
after verifying a render URL loads on their project. Default off =
original URLs, unchanged. If a variant fails in the browser, the
original URL is retried before the placeholder. Demo Unsplash URLs
use their native `?w=` widths without the flag; no other host gets an
invented CDN. No byte saving is claimed until the flag is on and
measured on the live site.
