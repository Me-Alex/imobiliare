import { describe, expect, it } from 'vitest'
import { CLUSTER_MAX_ZOOM, clusterPoints } from './map-clustering'

const point = (id: string, lat: number, lng: number) => ({ id, lat, lng })

// Piața Universității area: three listings within ~100 m, one far away.
const near = [
  point('a', 44.4355, 26.1025),
  point('b', 44.4359, 26.103),
  point('c', 44.4352, 26.102),
]
const far = point('z', 44.47, 26.03)

describe('clusterPoints', () => {
  it('clusters nearby points at city zoom with honest count', () => {
    const { clusters, singles } = clusterPoints([...near, far], 12)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]!.members.map((m) => m.id)).toEqual(['a', 'b', 'c'])
    expect(singles.map((s) => s.id)).toEqual(['z'])
  })

  it('no clustering at street zoom', () => {
    const { clusters, singles } = clusterPoints([...near, far], CLUSTER_MAX_ZOOM)
    expect(clusters).toHaveLength(0)
    expect(singles).toHaveLength(4)
  })

  it('highlighted point is never clustered (card/pin sync)', () => {
    const { clusters, singles } = clusterPoints([...near, far], 12, {
      highlightedId: 'a',
    })
    expect(singles.map((s) => s.id)).toContain('a')
    const clusteredIds = clusters.flatMap((c) => c.members.map((m) => m.id))
    expect(clusteredIds).not.toContain('a')
  })

  it('centroid is the member mean; ids stable per zoom/cell', () => {
    const first = clusterPoints(near, 12)
    const second = clusterPoints(near, 12)
    expect(first.clusters[0]!.id).toBe(second.clusters[0]!.id)
    expect(first.clusters[0]!.lat).toBeCloseTo(
      (44.4355 + 44.4359 + 44.4352) / 3,
      6,
    )
  })

  it('empty and single inputs stay singles', () => {
    expect(clusterPoints([], 12)).toEqual({ clusters: [], singles: [] })
    expect(clusterPoints([far], 12).singles).toEqual([far])
  })

  it('every point appears exactly once', () => {
    const points = [...near, far, point('y', 44.44, 26.09)]
    const { clusters, singles } = clusterPoints(points, 11)
    const ids = [
      ...clusters.flatMap((c) => c.members.map((m) => m.id)),
      ...singles.map((s) => s.id),
    ].sort()
    expect(ids).toEqual(['a', 'b', 'c', 'y', 'z'])
  })
})
