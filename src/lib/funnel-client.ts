'use client'

import { LS_KEYS } from './constants'
import { readBrowserPreference } from './storage'
import { funnelConsentGranted, type FunnelEvent } from './funnel-analytics'

/**
 * Consent-gated funnel emitter (Phase 87). Sends exactly
 * `{ event }` — no ids, no query text, no URL — and only when the
 * visitor explicitly accepted anonymous statistics ("all").
 * Fire-and-forget: analytics must never block or break a user action.
 * In-memory dedupe per page load for view-type events is the caller's
 * job via `onceKey` (kept locally, never sent).
 */
const sentOnce = new Set<string>()

export function emitFunnelEvent(event: FunnelEvent, onceKey?: string): void {
  try {
    if (!funnelConsentGranted(readBrowserPreference(LS_KEYS.COOKIES_ACCEPTED))) return
    if (onceKey) {
      const key = `${event}:${onceKey}`
      if (sentOnce.has(key)) return
      sentOnce.add(key)
    }
    const body = JSON.stringify({ event })
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon('/api/funnel', new Blob([body], { type: 'application/json' }))
      return
    }
    void fetch('/api/funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    // Never let statistics break the product.
  }
}
