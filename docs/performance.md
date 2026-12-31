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
