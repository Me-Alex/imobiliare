# Commute-to-point (driving time)

Catalog: set a destination on the map („Destinație") or by coordinates;
URL params `destinatie=lat,lng`, `timp-max=<minutes>`, `sortare=timp-drum`
are shareable. Detail pages reuse the saved destination (store +
localStorage). Server route: `POST /api/commute` (public, global D1 rate
limit 20/min/IP, fail-closed), OSRM **table** service, batch cap 60
listings per calculation, 6h in-memory cache, ≤1 upstream request/second
per isolate, identifying User-Agent.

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
