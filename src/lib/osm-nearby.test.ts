import { describe, expect, it } from 'vitest'
import {
  MIN_CENTROID_LISTINGS,
  buildOverpassQuery,
  formatDistanceM,
  listingsCentroid,
  osmCategoryLabel,
  parseOverpassResponse,
} from '@/lib/osm-nearby'

// Piața Universității, roughly.
const CENTER = { lat: 44.4355, lng: 26.1025 }

function node(lat: number, lon: number, tags: Record<string, string>) {
  return { type: 'node', id: Math.round(lat * 1e7), lat, lon, tags }
}

describe('listingsCentroid', () => {
  it('refuses below the minimum sample — no invented zone centre', () => {
    expect(listingsCentroid([])).toBeNull()
    expect(listingsCentroid([CENTER, CENTER])).toBeNull()
    expect(MIN_CENTROID_LISTINGS).toBe(3)
  })

  it('uses the median position, robust to one misplaced pin', () => {
    const result = listingsCentroid([
      { lat: 44.43, lng: 26.1 },
      { lat: 44.44, lng: 26.11 },
      { lat: 44.45, lng: 26.12 },
      { lat: 47.16, lng: 27.59 }, // Iași — misplaced
    ])
    expect(result?.sample).toBe(4)
    expect(result?.center.lat).toBeCloseTo(44.445, 3)
    expect(result?.center.lng).toBeCloseTo(26.115, 3)
  })

  it('drops non-finite / out-of-range coordinates before counting', () => {
    expect(
      listingsCentroid([
        CENTER,
        CENTER,
        { lat: Number.NaN, lng: 26.1 },
        { lat: 144, lng: 26.1 },
      ]),
    ).toBeNull()
  })
})

describe('buildOverpassQuery', () => {
  it('queries all categories in one around() union, no metro entrances', () => {
    const q = buildOverpassQuery(CENTER, 1500)
    expect(q).toContain('[out:json]')
    expect(q).toContain('(around:1500,44.435500,26.102500)')
    expect(q).toContain('["station"="subway"]')
    expect(q).toContain('["railway"="tram_stop"]')
    expect(q).toContain('["highway"="bus_stop"]')
    expect(q).toContain('["amenity"="school"]')
    expect(q).toContain('["amenity"="kindergarten"]')
    expect(q).toContain('["leisure"="park"]')
    expect(q).not.toContain('subway_entrance')
    expect(q).toContain('out center tags')
  })
})

describe('parseOverpassResponse', () => {
  it('classifies, names, distances and sorts nearest first', () => {
    const result = parseOverpassResponse(
      {
        elements: [
          node(44.4365, 26.1025, { name: 'Universitate', station: 'subway', railway: 'station' }),
          node(44.44, 26.11, { name: 'Parcul Cișmigiu', leisure: 'park' }),
          node(44.434, 26.1, { name: 'Colegiul Național', amenity: 'school' }),
        ],
      },
      CENTER,
      1500,
    )
    const metro = result.categories.find((c) => c.key === 'metro')
    expect(metro?.count).toBe(1)
    expect(metro?.nearest[0]?.name).toBe('Universitate')
    expect(metro?.nearest[0]?.distanceM).toBeGreaterThan(80)
    expect(metro?.nearest[0]?.distanceM).toBeLessThan(140)
    expect(result.categories.find((c) => c.key === 'park')?.count).toBe(1)
    expect(result.categories.find((c) => c.key === 'school')?.count).toBe(1)
    expect(result.categories.find((c) => c.key === 'bus')?.count).toBe(0)
  })

  it('uses way/relation centres', () => {
    const result = parseOverpassResponse(
      {
        elements: [
          {
            type: 'way',
            id: 1,
            center: { lat: 44.436, lon: 26.103 },
            tags: { name: 'Grădinița 1', amenity: 'kindergarten' },
          },
        ],
      },
      CENTER,
      1500,
    )
    expect(result.categories.find((c) => c.key === 'kindergarten')?.count).toBe(1)
  })

  it('drops unnamed points and points beyond the radius', () => {
    const result = parseOverpassResponse(
      {
        elements: [
          node(44.4356, 26.1026, { highway: 'bus_stop' }),
          node(44.4356, 26.1026, { name: '   ', highway: 'bus_stop' }),
          node(44.5, 26.2, { name: 'Departe', highway: 'bus_stop' }),
        ],
      },
      CENTER,
      1500,
    )
    expect(result.categories.find((c) => c.key === 'bus')?.count).toBe(0)
  })

  it('dedupes same-name stops keeping the nearest (both street sides)', () => {
    const result = parseOverpassResponse(
      {
        elements: [
          node(44.438, 26.1025, { name: 'Universitate', highway: 'bus_stop' }),
          node(44.4358, 26.1025, { name: 'universitate', highway: 'bus_stop' }),
          node(44.436, 26.1025, { name: 'Altă stație', highway: 'bus_stop' }),
        ],
      },
      CENTER,
      1500,
    )
    const bus = result.categories.find((c) => c.key === 'bus')
    expect(bus?.count).toBe(2)
    expect(bus?.nearest[0]?.distanceM).toBeLessThan(60)
  })

  it('caps the listed nearest but keeps the full count', () => {
    const elements = Array.from({ length: 9 }, (_, i) =>
      node(44.4355 + i * 0.001, 26.1025, { name: `Stația ${i}`, highway: 'bus_stop' }),
    )
    const bus = parseOverpassResponse({ elements }, CENTER, 1500).categories.find(
      (c) => c.key === 'bus',
    )
    expect(bus?.count).toBe(9)
    expect(bus?.nearest).toHaveLength(5)
    expect(bus?.nearest[0]?.name).toBe('Stația 0')
  })

  it('survives malformed payloads with empty categories', () => {
    for (const payload of [null, undefined, 'nope', 42, {}, { elements: 'x' }, { elements: [null, 7, { tags: null }] }]) {
      const result = parseOverpassResponse(payload, CENTER, 1500)
      expect(result.categories).toHaveLength(6)
      expect(result.categories.every((c) => c.count === 0)).toBe(true)
    }
  })

  it('does not classify unrelated tags', () => {
    const result = parseOverpassResponse(
      { elements: [node(44.4356, 26.1026, { name: 'Cafenea', amenity: 'cafe' })] },
      CENTER,
      1500,
    )
    expect(result.categories.every((c) => c.count === 0)).toBe(true)
  })
})

describe('osmCategoryLabel', () => {
  it('labels categories in both locales', () => {
    expect(osmCategoryLabel('metro', 'ro')).toBe('Metrou')
    expect(osmCategoryLabel('metro', 'en')).toBe('Metro')
    expect(osmCategoryLabel('kindergarten', 'en')).toBe('Kindergartens')
    expect(osmCategoryLabel('park', 'en')).toBe('Parks')
  })
})

describe('formatDistanceM', () => {
  it('rounds metres and uses Romanian decimal comma for km', () => {
    expect(formatDistanceM(347)).toBe('350 m')
    expect(formatDistanceM(999)).toBe('1000 m')
    expect(formatDistanceM(1234)).toBe('1,2 km')
  })
})
