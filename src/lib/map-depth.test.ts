import { describe, expect, it } from 'vitest'
import {
  heatIntensity,
  heatSummary,
  isValidMapDepthCenter,
  radiusBandSummary,
  salePricePerSqm,
  MIN_HEAT_LISTINGS,
  type MapDepthRow,
} from './map-depth'

const CENTER = { lat: 44.4268, lng: 26.1025 } // Piața Universității area

function row(partial: Partial<MapDepthRow> & { id: string }): MapDepthRow {
  return {
    lat: CENTER.lat,
    lng: CENTER.lng,
    price: 100_000,
    currency: 'EUR',
    areaSqm: 50,
    transaction: 'sale',
    zone: 'Centru',
    ...partial,
  }
}

// ~0.009° lat ≈ 1 km; offsets below are approximate on purpose and the
// assertions only rely on which side of a band edge they fall.
const near = (id: string, latOffset: number, partial: Partial<MapDepthRow> = {}) =>
  row({ id, lat: CENTER.lat + latOffset, ...partial })

describe('salePricePerSqm', () => {
  it('accepts EUR sale rows and rejects rent, non-EUR, demo and bad numbers', () => {
    expect(salePricePerSqm(row({ id: 'a' }))).toBe(2000)
    expect(salePricePerSqm(row({ id: 'b', transaction: 'inchiriere' }))).toBeNull()
    expect(salePricePerSqm(row({ id: 'c', currency: 'RON' }))).toBeNull()
    expect(salePricePerSqm(row({ id: 'd', isDemo: true }))).toBeNull()
    expect(salePricePerSqm(row({ id: 'e', price: 0 }))).toBeNull()
    expect(salePricePerSqm(row({ id: 'f', areaSqm: 0 }))).toBeNull()
    expect(salePricePerSqm(row({ id: 'g', transaction: 'vanzare' }))).toBe(2000)
  })
})

describe('radiusBandSummary', () => {
  it('returns null without a valid centre instead of inventing one', () => {
    expect(radiusBandSummary([], null)).toBeNull()
    expect(radiusBandSummary([], { lat: 0, lng: 0 })).toBeNull()
    expect(isValidMapDepthCenter(CENTER)).toBe(true)
  })

  it('counts annuli by straight-line distance, demo excluded but counted', () => {
    const summary = radiusBandSummary(
      [
        near('a', 0), // at centre → 0–0,5
        near('b', 0.003), // ~0.33 km → 0–0,5
        near('c', 0.007), // ~0.78 km → 0,5–1
        near('d', 0.02), // ~2.2 km → 2–3
        near('e', 0.09), // ~10 km → > 5
        near('demo', 0.001, { isDemo: true }),
        row({ id: 'no-coords', lat: null, lng: null }),
      ],
      CENTER,
    )!
    expect(summary.bands.map((band) => band.label)).toEqual([
      '0–0,5 km',
      '0,5–1 km',
      '1–2 km',
      '2–3 km',
      '3–5 km',
      '> 5 km',
    ])
    expect(summary.bands.map((band) => band.count)).toEqual([2, 1, 0, 1, 0, 1])
    expect(summary.bands[0]?.demoCount).toBe(1)
    expect(summary.locatedReal).toBe(5)
    expect(summary.demoLocated).toBe(1)
    expect(summary.withoutCoordinates).toBe(1)
  })

  it('shows a median only with at least 3 sale samples, rent never mixed', () => {
    const summary = radiusBandSummary(
      [
        near('a', 0.001, { price: 50_000 }), // 1000 €/m²
        near('b', 0.001, { price: 100_000 }), // 2000
        near('c', 0.001, { price: 150_000 }), // 3000
        near('rent', 0.001, { transaction: 'rent', price: 500 }),
        near('d', 0.02, { price: 100_000 }),
        near('e', 0.02, { price: 100_000 }),
      ],
      CENTER,
    )!
    expect(summary.bands[0]?.priceSample).toBe(3)
    expect(summary.bands[0]?.medianPricePerSqm).toBe(2000)
    // 2 samples in the 2–3 km band: n= is reported, median withheld.
    expect(summary.bands[3]?.priceSample).toBe(2)
    expect(summary.bands[3]?.medianPricePerSqm).toBeNull()
  })

  it('empty input yields zeroed bands, not fabricated figures', () => {
    const summary = radiusBandSummary([], CENTER)!
    expect(summary.locatedReal).toBe(0)
    expect(summary.bands.every((band) => band.count === 0 && band.medianPricePerSqm === null)).toBe(true)
  })
})

describe('heatSummary', () => {
  it('groups real listings into grid cells with n= and demo excluded', () => {
    const summary = heatSummary([
      row({ id: 'a', lat: 44.421, lng: 26.101, price: 50_000 }),
      row({ id: 'b', lat: 44.422, lng: 26.102, price: 100_000 }),
      row({ id: 'c', lat: 44.423, lng: 26.103, price: 150_000 }),
      row({ id: 'demo', lat: 44.4215, lng: 26.1015, isDemo: true }),
      row({ id: 'far', lat: 44.461, lng: 26.091 }),
      row({ id: 'no-coords', lat: null, lng: null }),
    ])
    expect(summary.locatedReal).toBe(4)
    expect(summary.demoLocated).toBe(1)
    expect(summary.withoutCoordinates).toBe(1)
    expect(summary.sufficient).toBe(false) // 4 < MIN_HEAT_LISTINGS
    expect(summary.cells).toHaveLength(2)
    const dense = summary.cells[0]!
    expect(dense.count).toBe(3)
    expect(dense.demoCount).toBe(1)
    expect(dense.priceSample).toBe(3)
    expect(dense.medianPricePerSqm).toBe(2000)
    expect(dense.bounds.south).toBeLessThanOrEqual(44.421)
    expect(dense.bounds.north).toBeGreaterThan(44.423)
    const sparse = summary.cells[1]!
    expect(sparse.count).toBe(1)
    expect(sparse.medianPricePerSqm).toBeNull()
    expect(summary.pricedCells).toBe(1)
    expect(summary.maxCount).toBe(3)
    expect(summary.minMedianPricePerSqm).toBe(2000)
    expect(summary.maxMedianPricePerSqm).toBe(2000)
  })

  it('demo-only cells are never drawn as heat', () => {
    const summary = heatSummary([
      row({ id: 'demo1', lat: 44.461, lng: 26.091, isDemo: true }),
      row({ id: 'demo2', lat: 44.462, lng: 26.092, isDemo: true }),
    ])
    expect(summary.cells).toEqual([])
    expect(summary.demoLocated).toBe(2)
    expect(summary.sufficient).toBe(false)
    expect(summary.minMedianPricePerSqm).toBeNull()
  })

  it('becomes sufficient at MIN_HEAT_LISTINGS real located listings', () => {
    const rows = Array.from({ length: MIN_HEAT_LISTINGS }, (_, i) =>
      row({ id: `r${i}`, lat: 44.42 + i * 0.001, lng: 26.1 }),
    )
    expect(heatSummary(rows).sufficient).toBe(true)
    expect(heatSummary(rows.slice(1)).sufficient).toBe(false)
  })

  it('is deterministic regardless of input order', () => {
    const rows = [
      row({ id: 'a', lat: 44.421, lng: 26.101 }),
      row({ id: 'b', lat: 44.461, lng: 26.091 }),
      row({ id: 'c', lat: 44.422, lng: 26.102 }),
    ]
    expect(heatSummary([...rows].reverse()).cells.map((cell) => cell.id)).toEqual(
      heatSummary(rows).cells.map((cell) => cell.id),
    )
  })
})

describe('heatIntensity', () => {
  it('scales within the range and stays mid for a degenerate range', () => {
    expect(heatIntensity(0, 0, 10)).toBe(0)
    expect(heatIntensity(10, 0, 10)).toBe(1)
    expect(heatIntensity(5, 0, 10)).toBe(0.5)
    expect(heatIntensity(99, 0, 10)).toBe(1)
    expect(heatIntensity(2000, 2000, 2000)).toBe(0.5)
    expect(heatIntensity(Number.NaN, 0, 10)).toBe(0)
  })
})
