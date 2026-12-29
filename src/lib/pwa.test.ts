import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  cacheDecision,
  isNeverCachePath,
  isStaticAssetPath,
  NEVER_CACHE_PREFIXES,
  PRECACHE_URLS,
  STATIC_CACHE,
  SW_VERSION,
} from './pwa'

const origin = 'https://example.test'
const decide = (path: string, mode = 'cors', method = 'GET') =>
  cacheDecision({ url: `${origin}${path}`, method, mode, origin })

describe('pwa cache policy', () => {
  it('never caches api/auth/account paths', () => {
    for (const path of ['/api/properties', '/cont/favorite', '/admin', '/login']) {
      expect(isNeverCachePath(path)).toBe(true)
      expect(decide(path)).toBe('bypass')
      expect(decide(path, 'navigate')).toBe('bypass')
    }
    expect(isNeverCachePath('/proprietati')).toBe(false)
    expect(isNeverCachePath('/contabil')).toBe(false)
  })

  it('static assets are cache-first, navigations network-first', () => {
    expect(decide('/_next/static/chunks/app.js')).toBe('static-cache-first')
    expect(decide('/icons/icon-192.png')).toBe('static-cache-first')
    expect(decide('/logo.svg')).toBe('static-cache-first')
    expect(decide('/', 'navigate')).toBe('navigation-network-first')
    expect(decide('/proprietati/apt-1', 'navigate')).toBe('navigation-network-first')
  })

  it('bypasses non-GET, cross-origin and unknown same-origin requests', () => {
    expect(decide('/_next/static/app.js', 'cors', 'POST')).toBe('bypass')
    expect(
      cacheDecision({ url: 'https://other.test/app.js', method: 'GET', mode: 'cors', origin }),
    ).toBe('bypass')
    expect(decide('/apiary')).toBe('bypass')
    expect(isStaticAssetPath('/proprietati')).toBe(false)
  })

  it('precache is offline page + icons only, cache is versioned', () => {
    expect(PRECACHE_URLS).toContain('/offline')
    expect(PRECACHE_URLS.some((u: string) => u.startsWith('/api') || u === '/')).toBe(false)
    expect(STATIC_CACHE).toContain(SW_VERSION)
  })

  it('public/sw.js mirrors the exclusions and version', () => {
    const sw = readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8')
    for (const prefix of NEVER_CACHE_PREFIXES) {
      expect(sw).toContain(`'${prefix}'`)
    }
    expect(sw).toContain(`'${SW_VERSION}'`)
    expect(sw).toContain("'/offline'")
    // No blanket runtime caching of successful responses.
    expect(sw).not.toContain('cache.put(event.request')
  })
})
