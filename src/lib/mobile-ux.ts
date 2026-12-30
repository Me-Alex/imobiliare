/**
 * Mobile UX pure helpers (Phase 49).
 *
 * Bottom navigation, discrete gallery swipe and reduced-data gallery
 * policy, kept DOM-free so they are unit-testable.
 *
 * Honesty notes:
 * - Swipe here is a discrete threshold gesture (release past a
 *   horizontal distance), not drag-follow / momentum / pinch. The UI
 *   copy must not claim more than that.
 * - Reduced-data mode never claims a measured saving. It only stops
 *   this app from requesting gallery photos (main image, thumbnails,
 *   neighbour preloads) until the user explicitly asks for them.
 */
import type { PageKey } from '@/store/slices/navigation'

// ─── Bottom navigation ──────────────────────────────────────────────

export type BottomNavItemId = 'acasa' | 'proprietati' | 'favorite' | 'zone' | 'cont'

export interface BottomNavItem {
  id: BottomNavItemId
  label: string
  page: PageKey
}

/**
 * Five thumb-reach destinations for <lg screens, where the desktop
 * header nav is hidden and only the hamburger sheet exists. The
 * account item goes to the dashboard when signed in, login otherwise.
 */
export function resolveBottomNavItems(input: { signedIn: boolean }): BottomNavItem[] {
  return [
    { id: 'acasa', label: 'Acasă', page: 'acasa' },
    { id: 'proprietati', label: 'Proprietăți', page: 'proprietati' },
    { id: 'favorite', label: 'Favorite', page: 'favorite' },
    { id: 'zone', label: 'Zone', page: 'zone' },
    { id: 'cont', label: 'Cont', page: input.signedIn ? 'dashboard' : 'login' },
  ]
}

const ACTIVE_BY_PAGE: Partial<Record<PageKey, BottomNavItemId>> = {
  acasa: 'acasa',
  proprietati: 'proprietati',
  // A listing belongs to Proprietăți, a zone detail to Zone.
  proprietate: 'proprietati',
  favorite: 'favorite',
  zone: 'zone',
  zona: 'zone',
  analiza: 'zone',
  login: 'cont',
  dashboard: 'cont',
  profil: 'cont',
  'vizionarile-mele': 'cont',
  'programare-vizionare': 'cont',
  'cautari-salvate': 'cont',
  'deal-room': 'cont',
  documente: 'cont',
  monede: 'cont',
  'proprietatile-mele': 'cont',
  'owner-dashboard': 'cont',
  crm: 'cont',
  admin: 'cont',
  'disponibilitate-staff': 'cont',
  'adauga-proprietate': 'cont',
}

/** Active bottom-nav item for a page, or null when none represents it. */
export function activeBottomNavId(page: PageKey): BottomNavItemId | null {
  return ACTIVE_BY_PAGE[page] ?? null
}

/**
 * Pages where the bottom nav would collide with an existing fixed
 * bottom surface or duplicate focused chrome:
 * - proprietate: the sticky property action bar owns the bottom edge
 * - adauga-proprietate: the property form has its own sticky action bar
 * - login: focused auth flow, no marketing chrome
 */
const BOTTOM_NAV_HIDDEN_PAGES = new Set<PageKey>(['proprietate', 'adauga-proprietate', 'login'])

export function shouldShowBottomNav(page: PageKey): boolean {
  return !BOTTOM_NAV_HIDDEN_PAGES.has(page)
}

// ─── Gallery swipe ──────────────────────────────────────────────────

export interface SwipePoint {
  x: number
  y: number
}

export type SwipeDirection = 'next' | 'prev'

/** Minimum horizontal travel (px) before a release counts as a swipe. */
export const SWIPE_THRESHOLD_PX = 48

/**
 * Resolve a discrete swipe from press/release points. Requires the
 * horizontal travel to clear the threshold AND dominate the vertical
 * travel, so ordinary page scrolling never flips the photo. Swipe
 * left = next photo, swipe right = previous (the lightbox's existing
 * convention). Returns null for taps, vertical scrolls and
 * non-finite input.
 */
export function resolveSwipe(input: {
  start: SwipePoint
  end: SwipePoint
  thresholdPx?: number
}): SwipeDirection | null {
  const { start, end } = input
  if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) return null
  const dx = end.x - start.x
  const dy = end.y - start.y
  const threshold = Math.max(1, input.thresholdPx ?? SWIPE_THRESHOLD_PX)
  if (Math.abs(dx) < threshold) return null
  if (Math.abs(dx) <= Math.abs(dy) * 1.5) return null
  return dx < 0 ? 'next' : 'prev'
}

/** Wrap-around gallery index; safe for empty/singleton galleries. */
export function stepGalleryIndex(current: number, total: number, direction: SwipeDirection): number {
  if (!Number.isFinite(total) || total <= 1) return 0
  const safeCurrent = Number.isFinite(current) ? Math.trunc(current) : 0
  const delta = direction === 'next' ? 1 : -1
  return ((safeCurrent + delta) % total + total) % total
}

// ─── Reduced-data gallery policy ────────────────────────────────────

export type GalleryMediaMode = 'placeholder' | 'image'

/**
 * Inline property gallery: in reduced-data mode the main photo is not
 * requested until the user taps to load it (`userLoaded`). Navigating
 * to another photo after that is itself an explicit request, so the
 * mode stays 'image'. Outside reduced-data mode photos load as before.
 */
export function galleryMediaMode(input: {
  reducedDataEnabled: boolean
  userLoaded: boolean
}): GalleryMediaMode {
  return input.reducedDataEnabled && !input.userLoaded ? 'placeholder' : 'image'
}

/**
 * Lightbox neighbour preloads are speculative requests: never make
 * them in reduced-data mode. The current photo still loads because
 * opening the lightbox was an explicit user action.
 */
export function shouldPreloadGalleryNeighbours(input: { reducedDataEnabled: boolean }): boolean {
  return !input.reducedDataEnabled
}

/**
 * Thumbnail strips request every photo in the gallery. In
 * reduced-data mode render numbered buttons instead of <img>, so
 * selecting a photo stays possible without requesting all of them.
 */
export function shouldRenderGalleryThumbnailImages(input: {
  reducedDataEnabled: boolean
  userLoaded: boolean
}): boolean {
  return galleryMediaMode(input) === 'image'
}
