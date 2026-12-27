import { describe, expect, it } from 'vitest'
import {
  countWithoutCoordinates,
  filterByMapArea,
  hasCoordinates,
  haversineKm,
  isWithinBounds,
  isWithinRadius,
} from './map-area'

const dorobanti = { id: 'a', lat: 44.467, lng: 26.099 }
const militari = { id: 'b', lat: 44.431, lng: 26.028 }
const noCoords = { id: 'c', lat: null, lng: null }
const zeroCoords = { id: 'd', lat: 0, lng: 0 }

describe('hasCoordinates', () => {
  it('accepts real coordinates and rejects missing or placeholder ones', () => {
    expect(hasCoordinates(dorobanti)).toBe(true)
    expect(hasCoordinates(noCoords)).toBe(false)
    expect(hasCoordinates(zeroCoords)).toBe(false)
    expect(hasCoordinates({ lat: 91, lng: 26 })).toBe(false)
    expect(hasCoordinates({ lat: Number.NaN, lng: 26 })).toBe(false)
  })
})

describe('bounds filtering', () => {
  const northBucharest = { south: 44.45, west: 26.07, north: 44.5, east: 26.12 }

  it('keeps listings inside the visible area only', () => {
    expect(isWithinBounds(dorobanti, northBucharest)).toBe(true)
    expect(isWithinBounds(militari, northBucharest)).toBe(false)
    expect(isWithinBounds(noCoords, northBucharest)).toBe(false)
    expect(filterByMapArea([dorobanti, militari, noCoords], northBucharest, null)).toEqual([dorobanti])
  })

  it('returns everything, including coordinate-less listings, without an area filter', () => {
    const all = [dorobanti, militari, noCoords]
    expect(filterByMapArea(all, null, null)).toBe(all)
  })

  it('ignores invalid bounds instead of emptying the catalog', () => {
    const all = [dorobanti, militari]
    expect(filterByMapArea(all, { south: 44.5, west: 26.1, north: 44.4, east: 26.0 }, null)).toBe(all)
  })
})

describe('radius filtering', () => {
  it('computes haversine distance in kilometres', () => {
    // Dorobanți → Militari is roughly 6 km across Bucharest.
    const distance = haversineKm(dorobanti, militari)
    expect(distance).toBeGreaterThan(5)
    expect(distance).toBeLessThan(7.5)
    expect(haversineKm(dorobanti, dorobanti)).toBe(0)
  })

  it('keeps listings within the radius and drops coordinate-less ones', () => {
    const radius = { lat: dorobanti.lat, lng: dorobanti.lng, km: 2 }
    expect(isWithinRadius(dorobanti, radius)).toBe(true)
    expect(isWithinRadius(militari, radius)).toBe(false)
    expect(filterByMapArea([dorobanti, militari, noCoords], null, radius)).toEqual([dorobanti])
  })

  it('requires both bounds and radius to match when both are active', () => {
    const bounds = { south: 44.4, west: 26.0, north: 44.5, east: 26.12 }
    const radius = { lat: dorobanti.lat, lng: dorobanti.lng, km: 1 }
    expect(filterByMapArea([dorobanti, militari], bounds, radius)).toEqual([dorobanti])
  })
})

describe('countWithoutCoordinates', () => {
  it('counts listings that cannot be placed on the map', () => {
    expect(countWithoutCoordinates([dorobanti, noCoords, zeroCoords])).toBe(2)
  })
})
