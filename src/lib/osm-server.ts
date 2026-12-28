import {
  buildOverpassQuery,
  parseOverpassResponse,
  type GeoPoint,
  type OsmNearbyResult,
} from '@/lib/osm-nearby'

/**
 * Server-side Overpass fetch (Phase 5 slice 7). The browser never talks
 * to Overpass: no CSP change, one shared cache, fair-use friendly.
 *
 * Cache: in-memory per isolate, 7 days for success (OSM surroundings
 * change slowly), 10 minutes for failure so an outage does not hammer
 * the public instance on every page view. On Cloudflare Workers the
 * memory cache is per-isolate and best-effort; the API routes also send
 * Cache-Control so shared caches can help. No database table — this is
 * derived public data, recomputable at any time.
 */

const OVERPASS_URL = process.env.OVERPASS_API_URL || 'https://overpass-api.de/api/interpreter'
const SUCCESS_TTL_MS = 7 * 24 * 60 * 60 * 1000
const FAILURE_TTL_MS = 10 * 60 * 1000
const FETCH_TIMEOUT_MS = 10_000
const MAX_CACHE_ENTRIES = 200

export type OsmFetchOutcome =
  | { status: 'ok'; fetchedAt: string; result: OsmNearbyResult }
  | { status: 'unavailable' }

interface CacheEntry {
  expiresAt: number
  outcome: OsmFetchOutcome
}

const cache = new Map<string, CacheEntry>()

function cacheKey(center: GeoPoint, radiusM: number): string {
  // ~11 m rounding: nearby listings share one Overpass answer.
  return `${center.lat.toFixed(4)},${center.lng.toFixed(4)},${radiusM}`
}

export async function fetchOsmNearby(
  center: GeoPoint,
  radiusM: number,
): Promise<OsmFetchOutcome> {
  const key = cacheKey(center, radiusM)
  const cached = cache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.outcome

  let outcome: OsmFetchOutcome
  try {
    const response = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        // Overpass fair-use: identify the application.
        'User-Agent': 'HQS-Imobiliare/1.0 (zone surroundings; https://hqs-imobiliare.floreaalexandru2002.workers.dev)',
      },
      body: new URLSearchParams({ data: buildOverpassQuery(center, radiusM) }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`)
    const payload: unknown = await response.json()
    outcome = {
      status: 'ok',
      fetchedAt: new Date().toISOString(),
      result: parseOverpassResponse(payload, center, radiusM),
    }
  } catch (error) {
    // Honest failure state upstream; never break the page, never invent.
    console.error('Overpass fetch failed:', error instanceof Error ? error.message : error)
    outcome = { status: 'unavailable' }
  }

  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, {
    expiresAt: Date.now() + (outcome.status === 'ok' ? SUCCESS_TTL_MS : FAILURE_TTL_MS),
    outcome,
  })
  return outcome
}
