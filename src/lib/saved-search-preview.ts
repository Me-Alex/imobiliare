import { matchReasons } from './shortlist'
import { diagnoseSavedSearchHealth, type SavedSearchHealth } from './zero-results'
import type { Property, SavedSearch } from './types'

/**
 * Saved-search instant match preview (Phase 109).
 *
 * Inventory: the save dialog listed criteria but never said whether
 * anything currently matches; the saved-searches page showed health
 * (Phase 85) only after saving. This computes, from the real loaded
 * catalogue, the current match count (real/demo split), up to three
 * real examples, and — at zero real matches — the Phase 85 diagnosis
 * naming the filter whose relaxation recovers the most. Matching uses
 * matchReasons, the same semantics as the visit-time check (including
 * the drawn polygon). Nothing is estimated: an unloaded catalogue is
 * 'unknown', demo matches are labelled demo, never real inventory.
 */

export interface SavedSearchPreviewExample {
  id: string
  title: string
  slug: string
  price: number
  currency: string
  zone: string
  rooms: number
  isDemo: boolean
}

export interface SavedSearchPreview {
  state: 'unknown' | 'matches' | 'demo-only' | 'zero'
  matchingReal: number
  matchingDemo: number
  catalogueReal: number
  catalogueDemo: number
  /** Up to 3 examples, real first, newest first within each group. */
  examples: SavedSearchPreviewExample[]
  /** Zero/demo-only diagnosis (Phase 85); null when real matches exist. */
  health: SavedSearchHealth | null
  label: string
}

export const SAVED_SEARCH_PREVIEW_EXAMPLES = 3

export function previewSavedSearchMatches(
  catalogue: readonly Property[] | null,
  filters: SavedSearch['filters'],
): SavedSearchPreview {
  if (!catalogue) {
    return {
      state: 'unknown', matchingReal: 0, matchingDemo: 0,
      catalogueReal: 0, catalogueDemo: 0, examples: [], health: null,
      label: 'Catalogul se încarcă; potrivirile curente nu pot fi calculate încă.',
    }
  }
  const published = catalogue.filter((p) => p.status === 'PUBLISHED')
  const catalogueDemo = published.filter((p) => p.isDemo).length
  const matched = published.filter((p) => matchReasons(p, filters).matches)
  const real = matched.filter((p) => !p.isDemo)
  const demo = matched.filter((p) => p.isDemo)
  const byNewest = (a: Property, b: Property) =>
    Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id)
  const examples = [...real.sort(byNewest), ...demo.sort(byNewest)]
    .slice(0, SAVED_SEARCH_PREVIEW_EXAMPLES)
    .map((p) => ({
      id: p.id, title: p.title, slug: p.slug, price: p.price,
      currency: p.currency, zone: p.zone, rooms: p.rooms, isDemo: Boolean(p.isDemo),
    }))
  const base = {
    matchingReal: real.length, matchingDemo: demo.length,
    catalogueReal: published.length - catalogueDemo, catalogueDemo, examples,
  }
  if (real.length > 0) {
    return {
      ...base, state: 'matches', health: null,
      label: `${real.length} ${real.length === 1 ? 'anunț real corespunde' : 'anunțuri reale corespund'} acum${demo.length ? ` (plus ${demo.length} demo)` : ''}.`,
    }
  }
  const health = diagnoseSavedSearchHealth(catalogue, { filters })
  return {
    ...base,
    state: demo.length > 0 ? 'demo-only' : 'zero',
    health,
    label: health.label,
  }
}
