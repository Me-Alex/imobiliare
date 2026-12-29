/**
 * Map pin clustering (Phase 6 slice 3).
 *
 * Pure greedy radius clustering in Web-Mercator pixel space — no new dependency
 * (leaflet.markercluster would add bundle + its own CSS/icon assets for
 * behaviour we can do deterministically here and unit-test).
 *
 * Rules:
 * - At zoom >= CLUSTER_MAX_ZOOM every point renders as its own pin.
 * - Below that, points within CLUSTER_CELL_PX pixels of a seed point
 *   group into one cluster badge with the honest member count.
 * - The highlighted point (card hover/selection sync) is always
 *   excluded from clustering so its pin stays visible and hoverable.
 * - Output is deterministic: clusters sorted by first member id,
 *   members keep input order.
 */

export const CLUSTER_MAX_ZOOM = 15
export const CLUSTER_CELL_PX = 72

export interface ClusterPoint {
  id: string
  lat: number
  lng: number
}

export interface MapCluster<T extends ClusterPoint> {
  /** Stable id derived from zoom + cell, for marker reuse. */
  id: string
  lat: number
  lng: number
  members: T[]
}

export interface ClusteringResult<T extends ClusterPoint> {
  clusters: MapCluster<T>[]
  singles: T[]
}

/** Web-Mercator pixel coordinates at a zoom level (256px tiles). */
export function projectToPixels(
  lat: number,
  lng: number,
  zoom: number,
): { x: number; y: number } {
  const scale = 256 * 2 ** zoom
  const x = ((lng + 180) / 360) * scale
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat))
  const sin = Math.sin((clampedLat * Math.PI) / 180)
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale
  return { x, y }
}

export function clusterPoints<T extends ClusterPoint>(
  points: T[],
  zoom: number,
  options: { highlightedId?: string | null; cellPx?: number } = {},
): ClusteringResult<T> {
  const radiusPx = options.cellPx ?? CLUSTER_CELL_PX
  if (zoom >= CLUSTER_MAX_ZOOM || points.length < 2) {
    return { clusters: [], singles: [...points] }
  }

  // Greedy radius clustering in pixel space (grid cells split neighbours
  // at cell boundaries). Catalog pages are bounded, so O(n^2) is fine.
  const projected = points.map((point) => ({
    point,
    ...projectToPixels(point.lat, point.lng, zoom),
  }))
  const assigned = new Set<string>()
  const clusters: MapCluster<T>[] = []
  const singles: T[] = []

  for (const seed of projected) {
    if (assigned.has(seed.point.id)) continue
    if (seed.point.id === options.highlightedId) {
      assigned.add(seed.point.id)
      singles.push(seed.point)
      continue
    }
    const members = projected.filter(
      (candidate) =>
        !assigned.has(candidate.point.id) &&
        candidate.point.id !== options.highlightedId &&
        Math.hypot(candidate.x - seed.x, candidate.y - seed.y) <= radiusPx,
    )
    for (const member of members) assigned.add(member.point.id)
    if (members.length === 1) {
      singles.push(seed.point)
      continue
    }
    const memberPoints = members.map((m) => m.point)
    clusters.push({
      id: `cluster:${zoom}:${seed.point.id}`,
      lat: memberPoints.reduce((sum, m) => sum + m.lat, 0) / memberPoints.length,
      lng: memberPoints.reduce((sum, m) => sum + m.lng, 0) / memberPoints.length,
      members: memberPoints,
    })
  }

  clusters.sort((a, b) =>
    (a.members[0]?.id ?? '').localeCompare(b.members[0]?.id ?? ''),
  )
  const order = new Map(points.map((point, index) => [point.id, index]))
  singles.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
  return { clusters, singles }
}
