import { describe, expect, it } from 'vitest'
import {
  filterByMapArea,
  isSimplePolygon,
  isValidPolygon,
  isWithinPolygon,
  normalizePolygon,
  parsePolygonParam,
  serializePolygonParam,
  MAX_POLYGON_VERTICES,
  type MapPolygon,
} from '@/lib/map-area'

// Square around central Bucharest.
const SQUARE: MapPolygon = [
  { lat: 44.42, lng: 26.09 },
  { lat: 44.42, lng: 26.11 },
  { lat: 44.44, lng: 26.11 },
  { lat: 44.44, lng: 26.09 },
]

describe('polygon validation', () => {
  it('accepts a simple square, with or without closing repeat', () => {
    expect(isValidPolygon(SQUARE)).toBe(true)
    expect(isValidPolygon([...SQUARE, SQUARE[0]!])).toBe(true)
    expect(normalizePolygon([...SQUARE, SQUARE[0]!])).toHaveLength(4)
  })
  it('rejects fewer than 3 points and collinear shapes', () => {
    expect(isValidPolygon(SQUARE.slice(0, 2))).toBe(false)
    expect(isValidPolygon([
      { lat: 44.42, lng: 26.09 }, { lat: 44.43, lng: 26.1 }, { lat: 44.44, lng: 26.11 },
    ])).toBe(false)
  })
  it('rejects self-intersecting bow-tie instead of reinterpreting it', () => {
    const bowTie: MapPolygon = [SQUARE[0]!, SQUARE[2]!, SQUARE[1]!, SQUARE[3]!]
    expect(isSimplePolygon(bowTie)).toBe(false)
    expect(isValidPolygon(bowTie)).toBe(false)
  })
  it('rejects out-of-range coordinates and caps vertices', () => {
    expect(isValidPolygon([{ lat: 91, lng: 26 }, ...SQUARE.slice(1)])).toBe(false)
    const many = Array.from({ length: MAX_POLYGON_VERTICES + 1 }, (_, i) => {
      const angle = (i / (MAX_POLYGON_VERTICES + 1)) * Math.PI * 2
      return { lat: 44.43 + Math.sin(angle) * 0.01, lng: 26.1 + Math.cos(angle) * 0.01 }
    })
    expect(isValidPolygon(many)).toBe(false)
  })
})

describe('point in polygon', () => {
  it('inside, outside, on edge, on vertex', () => {
    expect(isWithinPolygon({ lat: 44.43, lng: 26.1 }, SQUARE)).toBe(true)
    expect(isWithinPolygon({ lat: 44.5, lng: 26.1 }, SQUARE)).toBe(false)
    expect(isWithinPolygon({ lat: 44.42, lng: 26.1 }, SQUARE)).toBe(true)
    expect(isWithinPolygon({ lat: 44.42, lng: 26.09 }, SQUARE)).toBe(true)
  })
  it('concave polygon notch is outside; no coords excluded', () => {
    const concave: MapPolygon = [
      { lat: 44.42, lng: 26.09 }, { lat: 44.42, lng: 26.11 },
      { lat: 44.43, lng: 26.1 }, { lat: 44.44, lng: 26.11 },
      { lat: 44.44, lng: 26.09 },
    ]
    expect(isWithinPolygon({ lat: 44.425, lng: 26.108 }, concave)).toBe(false)
    expect(isWithinPolygon({ lat: 44.425, lng: 26.1 }, concave)).toBe(true)
    expect(isWithinPolygon({ lat: null, lng: null }, SQUARE)).toBe(false)
  })
})

describe('polygon URL param', () => {
  it('round-trips', () => {
    const param = serializePolygonParam(SQUARE)
    expect(param).toBe('44.42,26.09;44.42,26.11;44.44,26.11;44.44,26.09')
    expect(parsePolygonParam(param)).toEqual(SQUARE)
  })
  it('malformed params are ignored (null), never guessed', () => {
    expect(parsePolygonParam(null)).toBeNull()
    expect(parsePolygonParam('')).toBeNull()
    expect(parsePolygonParam('44.42,26.09;44.44,26.11')).toBeNull()
    expect(parsePolygonParam('a,b;c,d;e,f')).toBeNull()
    expect(parsePolygonParam('44.42;44.43;44.44')).toBeNull()
    expect(parsePolygonParam('44.42,26.09,1;44.42,26.11;44.44,26.11')).toBeNull()
    // bow-tie in URL
    expect(parsePolygonParam('44.42,26.09;44.44,26.11;44.42,26.11;44.44,26.09')).toBeNull()
  })
})

describe('filterByMapArea with polygon', () => {
  const listings = [
    { id: 'in', lat: 44.43, lng: 26.1 },
    { id: 'out', lat: 44.5, lng: 26.1 },
    { id: 'none', lat: null, lng: null },
  ]
  it('polygon alone filters and excludes coord-less', () => {
    expect(filterByMapArea(listings, null, null, SQUARE).map((l) => l.id)).toEqual(['in'])
  })
  it('composes with radius (both must match); invalid polygon ignored', () => {
    expect(filterByMapArea(listings, null, { lat: 44.43, lng: 26.1, km: 0.5 }, SQUARE).map((l) => l.id)).toEqual(['in'])
    expect(filterByMapArea(listings, null, null, SQUARE.slice(0, 2))).toHaveLength(3)
  })
})

describe('catalog URL integration', () => {
  it('poligon param parses and serializes; malformed ignored', async () => {
    const { parseCatalogParams, serializeCatalogParams, DEFAULT_CATALOG_STATE } = await import('@/lib/catalog-url')
    const state = parseCatalogParams(new URLSearchParams('poligon=44.42,26.09;44.42,26.11;44.44,26.11;44.44,26.09&vizualizare=impartit'))
    expect(state.mapPolygon).toEqual(SQUARE)
    expect(serializeCatalogParams(state).get('poligon')).toBe('44.42,26.09;44.42,26.11;44.44,26.11;44.44,26.09')
    expect(parseCatalogParams(new URLSearchParams('poligon=garbage')).mapPolygon).toBeNull()
    expect(serializeCatalogParams({ ...DEFAULT_CATALOG_STATE, mapPolygon: SQUARE.slice(0, 2) }).get('poligon')).toBeNull()
  })
})
