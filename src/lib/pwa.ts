/**
 * PWA cache policy (Phase 8 slice 2) — pure logic mirrored by
 * public/sw.js (a service worker cannot import app modules; the
 * inventory test asserts the two stay in agreement on exclusions).
 *
 * Conservative by design: only same-origin static assets are cached.
 * Navigations are network-first with an offline fallback page, and
 * API/auth/account traffic is never intercepted for caching — a stale
 * private response is worse than no offline support.
 */

export const SW_VERSION = 'v1'
export const STATIC_CACHE = `hqs-static-${SW_VERSION}`
export const OFFLINE_URL = '/offline'

/** Paths that must never be cached or served from cache. */
export const NEVER_CACHE_PREFIXES = ['/api/', '/cont', '/admin', '/login'] as const

const STATIC_EXTENSIONS = [
  '.js', '.css', '.woff', '.woff2', '.ttf',
  '.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico',
] as const

export function isNeverCachePath(pathname: string): boolean {
  return NEVER_CACHE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`),
  )
}

export function isStaticAssetPath(pathname: string): boolean {
  if (pathname.startsWith('/_next/static/')) return true
  if (pathname.startsWith('/icons/') || pathname.startsWith('/fonts/')) return true
  return STATIC_EXTENSIONS.some((ext) => pathname.toLowerCase().endsWith(ext))
}

export type CacheDecision = 'static-cache-first' | 'navigation-network-first' | 'bypass'

export function cacheDecision(input: {
  url: string
  method: string
  mode: string
  origin: string
}): CacheDecision {
  if (input.method !== 'GET') return 'bypass'
  let parsed: URL
  try {
    parsed = new URL(input.url)
  } catch {
    return 'bypass'
  }
  if (parsed.origin !== input.origin) return 'bypass'
  if (isNeverCachePath(parsed.pathname)) return 'bypass'
  if (input.mode === 'navigate') return 'navigation-network-first'
  if (isStaticAssetPath(parsed.pathname)) return 'static-cache-first'
  return 'bypass'
}

/** Precache list: offline fallback + icons only. No HTML app shell —
 *  pages carry live data and must not be served stale. */
export const PRECACHE_URLS = [
  OFFLINE_URL,
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/logo.svg',
] as const
