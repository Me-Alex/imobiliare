'use client'

import { useEffect, useRef } from 'react'
import { catalogStatesEqual, parseCatalogParams, serializeCatalogParams, type CatalogFilterState } from '@/lib/catalog-url'
import { useAppStore } from '@/store/use-app-store'

const SCROLL_KEY_PREFIX = 'hqs-catalog-scroll:'

function stateFromStore(): CatalogFilterState {
  const s = useAppStore.getState()
  return {
    searchQuery: s.searchQuery,
    selectedZone: s.selectedZone,
    selectedType: s.selectedType,
    transaction: s.transaction,
    priceRange: s.priceRange,
    rooms: s.rooms,
    minArea: s.minArea,
    maxArea: s.maxArea,
    featuredOnly: s.featuredOnly,
    virtualTourFilter: s.virtualTourFilter,
    sort: s.sort,
    viewMode: s.viewMode,
    mapViewMode: s.mapViewMode,
    splitViewMode: s.splitViewMode,
    mapBounds: s.mapBounds,
    mapRadius: s.mapRadius,
    mapPolygon: s.mapPolygon,
    commuteDestination: s.commuteDestination,
    commuteMaxMinutes: s.commuteMaxMinutes,
    commuteDestination2: s.commuteDestination2,
    commuteMaxMinutes2: s.commuteMaxMinutes2,
    commuteFilterMode: s.commuteFilterMode,
    maxPricePerRoom: s.maxPricePerRoom,
    maxPricePerSqm: s.maxPricePerSqm,
    maxTotalMonthlyCost: s.maxTotalMonthlyCost,
  }
}

/**
 * Keeps /proprietati filters in the URL (Phase 1):
 * - on mount / Back-Forward, URL params win and hydrate the store;
 * - filter changes replaceState the serialized params (debounced, so
 *   typing in search/budget does not spam history);
 * - scroll position is remembered per catalog URL and restored when
 *   returning from a property detail.
 */
export function useCatalogUrlSync() {
  const hydratedFor = useRef<string | null>(null)

  useEffect(() => {
    if (window.location.pathname !== '/proprietati') return

    const applyUrl = () => {
      const fromUrl = parseCatalogParams(new URLSearchParams(window.location.search))
      if (!catalogStatesEqual(fromUrl, stateFromStore())) {
        useAppStore.getState().setCatalogState(fromUrl)
      }
      hydratedFor.current = window.location.search
    }
    if (window.location.search) {
      applyUrl()
    } else {
      // Entered via an in-app action that set filters in the store
      // (zone map, CTAs): publish them to the URL instead of resetting.
      const params = serializeCatalogParams(stateFromStore())
      const query = params.toString()
      if (query) window.history.replaceState(window.history.state, '', `/proprietati?${query}`)
      hydratedFor.current = window.location.search
    }

    const restoreScroll = () => {
      try {
        const saved = sessionStorage.getItem(`${SCROLL_KEY_PREFIX}${window.location.pathname}${window.location.search}`)
        if (!saved) return
        const target = Number(saved)
        if (!Number.isFinite(target) || target <= 0) return
        let attempts = 0
        const timer = window.setInterval(() => {
          attempts += 1
          window.scrollTo({ top: target, behavior: 'auto' })
          if (attempts >= 20 || Math.abs(window.scrollY - target) < 4) window.clearInterval(timer)
        }, 100)
      } catch {
        // Scroll restoration is best-effort.
      }
    }
    const navEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (navEntry?.type === 'back_forward') restoreScroll()

    const onPopState = () => {
      if (window.location.pathname !== '/proprietati') return
      applyUrl()
      restoreScroll()
    }
    window.addEventListener('popstate', onPopState)

    let scrollTimer: number | undefined
    const onScroll = () => {
      window.clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(() => {
        try {
          sessionStorage.setItem(
            `${SCROLL_KEY_PREFIX}${window.location.pathname}${window.location.search}`,
            String(window.scrollY),
          )
        } catch {
          // Ignore storage failures.
        }
      }, 150)
    }
    window.addEventListener('scroll', onScroll, { passive: true })

    let replaceTimer: number | undefined
    const unsubscribe = useAppStore.subscribe(() => {
      if (window.location.pathname !== '/proprietati') return
      window.clearTimeout(replaceTimer)
      replaceTimer = window.setTimeout(() => {
        if (window.location.pathname !== '/proprietati') return
        const params = serializeCatalogParams(stateFromStore())
        const query = params.toString()
        const next = query ? `/proprietati?${query}` : '/proprietati'
        const current = `${window.location.pathname}${window.location.search}`
        if (next !== current) {
          window.history.replaceState(window.history.state, '', next)
          hydratedFor.current = window.location.search
        }
      }, 300)
    })

    return () => {
      window.removeEventListener('popstate', onPopState)
      window.removeEventListener('scroll', onScroll)
      window.clearTimeout(scrollTimer)
      window.clearTimeout(replaceTimer)
      unsubscribe()
    }
  }, [])
}
