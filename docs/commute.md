# Commute-to-point (driving time)

Catalog: set a destination on the map („Destinație 1") or by coordinates;
URL params `destinatie=lat,lng`, `timp-max=<minutes>`, `sortare=timp-drum`
are shareable. Detail pages reuse the saved destination (store +
localStorage). Server route: `POST /api/commute` (public, global D1 rate
limit 20/min/IP, fail-closed), OSRM **table** service, batch cap 60
listings per calculation, 6h in-memory cache, ≤1 upstream request/second
per isolate, identifying User-Agent.

## Two destinations (Phase 58)

An optional second destination (e.g. office + school) can be set on the
map („Destinație 2") or by coordinates in the panel. Shareable params:
`destinatie-2=lat,lng`, `timp-max-2=<minutes>`, `mod-timp=fiecare|suma`
(default `fiecare`), and sorts `sortare=timp-drum` (destination 1),
`timp-drum-2`, `timp-drum-suma` (sum of both legs), `timp-drum-maxim`
(worst leg). Single-destination links keep working unchanged; a lone
`destinatie-2` is promoted to the destination instead of being dropped.

- Filter `fiecare`: each destination within its own cap (`timp-max`,
  `timp-max-2`); a leg without a cap does not exclude listings.
- Filter `suma`: the two driving times added together within one total
  cap (`timp-max`, up to 360); `timp-max-2` does not apply in this mode.
  A "worst leg ≤ X" filter is not offered separately because it is
  exactly equivalent to `fiecare` with the same cap on both legs — the
  panel says so; the worst leg is a sort option, where it differs.
- Cards and the detail page show both times, each with its own honest
  state (Demo / no coordinates / no route / unavailable per destination).
  Combined criteria (sum, worst leg) are unknown — never estimated —
  when either leg has no calculated time, and sort last.
- Both destinations are two columns of the **same** OSRM table call
  (`destinations=n;n+1`), so the 60-listing cap, 6h cache, rate limit
  and ≤1 upstream request/second fair-use budget are unchanged. The API
  accepts optional `destination2` and returns `results` plus
  `results2` only when a second destination was sent.
- Saved searches still store no destinations (private points); commute
  sorts remain unshareable through saved searches for the same reason.

## Honesty constraints

- **Driving only.** Verified live 2026-12-29: the public OSRM demo
  answers `foot`/`bike` profile names with identical driving
  durations/distances (aliases to the car profile). Walking, cycling and
  transit times are therefore not shown — they would be fabricated.
- **Free-flow estimate.** Durations come from OSM road data and speed
  profiles; no live or historical traffic. UI says „fără trafic".
- Demo listings and listings without coordinates get no time; unknown
  times sort last and are excluded only when a max-minutes filter is set.
- Attribution shown in UI: © OpenStreetMap contributors (ODbL), OSRM.

## Fair use / production requirement

`router.project-osrm.org` is the FOSSGIS-sponsored OSRM demo server:
reasonable, **non-commercial** use, ≤1 request/second, no uptime/latency/
freshness guarantees, access may be withdrawn. That is acceptable for
development and evaluation, **not** as a production dependency of a
commercial platform. Before relying on commute times in production, set
`OSRM_API_URL` to a self-hosted OSRM instance (Romania extract is small)
or a commercial routing provider with an OSRM-compatible table API.
Until then the feature degrades honestly: upstream failure shows
„indisponibil" and the catalog stays usable unfiltered.
