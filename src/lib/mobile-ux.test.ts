import { describe, expect, it } from 'vitest'
import {
  activeBottomNavId,
  galleryMediaMode,
  resolveBottomNavItems,
  resolveSwipe,
  shouldPreloadGalleryNeighbours,
  shouldRenderGalleryThumbnailImages,
  shouldShowBottomNav,
  stepGalleryIndex,
} from './mobile-ux'

describe('resolveBottomNavItems', () => {
  it('offers five destinations with Cont pointing at login when signed out', () => {
    const items = resolveBottomNavItems({ signedIn: false })
    expect(items.map((item) => item.id)).toEqual(['acasa', 'proprietati', 'favorite', 'zone', 'cont'])
    expect(items.at(-1)).toEqual({ id: 'cont', label: 'Cont', page: 'login' })
  })

  it('points Cont at the dashboard when signed in', () => {
    expect(resolveBottomNavItems({ signedIn: true }).at(-1)?.page).toBe('dashboard')
  })
})

describe('activeBottomNavId', () => {
  it('maps detail pages to their parent destination', () => {
    expect(activeBottomNavId('proprietate')).toBe('proprietati')
    expect(activeBottomNavId('zona')).toBe('zone')
    expect(activeBottomNavId('analiza')).toBe('zone')
  })

  it('maps account pages to Cont', () => {
    expect(activeBottomNavId('dashboard')).toBe('cont')
    expect(activeBottomNavId('vizionarile-mele')).toBe('cont')
    expect(activeBottomNavId('login')).toBe('cont')
  })

  it('returns null for pages no bottom item represents', () => {
    expect(activeBottomNavId('calculator')).toBeNull()
    expect(activeBottomNavId('contact')).toBeNull()
    expect(activeBottomNavId('compara')).toBeNull()
  })
})

describe('shouldShowBottomNav', () => {
  it('hides where a sticky action bar or focused flow owns the bottom edge', () => {
    expect(shouldShowBottomNav('proprietate')).toBe(false)
    expect(shouldShowBottomNav('adauga-proprietate')).toBe(false)
    expect(shouldShowBottomNav('login')).toBe(false)
  })

  it('shows on public and account pages', () => {
    expect(shouldShowBottomNav('acasa')).toBe(true)
    expect(shouldShowBottomNav('proprietati')).toBe(true)
    expect(shouldShowBottomNav('dashboard')).toBe(true)
    expect(shouldShowBottomNav('favorite')).toBe(true)
  })
})

describe('resolveSwipe', () => {
  it('swipe left is next, swipe right is prev', () => {
    expect(resolveSwipe({ start: { x: 200, y: 100 }, end: { x: 120, y: 105 } })).toBe('next')
    expect(resolveSwipe({ start: { x: 100, y: 100 }, end: { x: 190, y: 95 } })).toBe('prev')
  })

  it('ignores taps and short drags below the threshold', () => {
    expect(resolveSwipe({ start: { x: 100, y: 100 }, end: { x: 100, y: 100 } })).toBeNull()
    expect(resolveSwipe({ start: { x: 100, y: 100 }, end: { x: 140, y: 100 } })).toBeNull()
  })

  it('ignores mostly-vertical movement so page scroll never flips the photo', () => {
    expect(resolveSwipe({ start: { x: 100, y: 300 }, end: { x: 170, y: 120 } })).toBeNull()
    expect(resolveSwipe({ start: { x: 100, y: 100 }, end: { x: 160, y: 220 } })).toBeNull()
  })

  it('rejects non-finite coordinates', () => {
    expect(resolveSwipe({ start: { x: Number.NaN, y: 0 }, end: { x: 200, y: 0 } })).toBeNull()
    expect(resolveSwipe({ start: { x: 0, y: 0 }, end: { x: Number.POSITIVE_INFINITY, y: 0 } })).toBeNull()
  })

  it('honours a custom threshold', () => {
    expect(resolveSwipe({ start: { x: 0, y: 0 }, end: { x: -30, y: 0 }, thresholdPx: 24 })).toBe('next')
  })
})

describe('stepGalleryIndex', () => {
  it('wraps at both ends', () => {
    expect(stepGalleryIndex(2, 3, 'next')).toBe(0)
    expect(stepGalleryIndex(0, 3, 'prev')).toBe(2)
    expect(stepGalleryIndex(0, 3, 'next')).toBe(1)
  })

  it('is safe for empty and singleton galleries', () => {
    expect(stepGalleryIndex(0, 0, 'next')).toBe(0)
    expect(stepGalleryIndex(0, 1, 'prev')).toBe(0)
  })
})

describe('reduced-data gallery policy', () => {
  it('holds the main photo behind a placeholder until the user loads it', () => {
    expect(galleryMediaMode({ reducedDataEnabled: true, userLoaded: false })).toBe('placeholder')
    expect(galleryMediaMode({ reducedDataEnabled: true, userLoaded: true })).toBe('image')
    expect(galleryMediaMode({ reducedDataEnabled: false, userLoaded: false })).toBe('image')
  })

  it('never preloads lightbox neighbours in reduced-data mode', () => {
    expect(shouldPreloadGalleryNeighbours({ reducedDataEnabled: true })).toBe(false)
    expect(shouldPreloadGalleryNeighbours({ reducedDataEnabled: false })).toBe(true)
  })

  it('renders numbered thumbnail buttons instead of images until loaded', () => {
    expect(shouldRenderGalleryThumbnailImages({ reducedDataEnabled: true, userLoaded: false })).toBe(false)
    expect(shouldRenderGalleryThumbnailImages({ reducedDataEnabled: true, userLoaded: true })).toBe(true)
    expect(shouldRenderGalleryThumbnailImages({ reducedDataEnabled: false, userLoaded: false })).toBe(true)
  })
})
