import { describe, expect, it } from 'vitest'
import {
  applyCommute, buildOsrmTableUrl, formatCommute, parseDestinationParam,
  parseMaxMinutesParam, parseOsrmTable, serializeDestinationParam,
  type CommuteResult,
} from './commute'

describe('commute destination params', () => {
  it('round-trips and rejects malformed', () => {
    expect(parseDestinationParam('44.4268,26.1025')).toEqual({ lat: 44.4268, lng: 26.1025 })
    expect(serializeDestinationParam({ lat: 44.426801, lng: 26.1025 })).toBe('44.4268,26.1025')
    expect(parseDestinationParam('abc')).toBeNull()
    expect(parseDestinationParam('91,26')).toBeNull()
    expect(parseDestinationParam('0,0')).toBeNull()
    expect(parseDestinationParam(null)).toBeNull()
  })
  it('bounds max minutes', () => {
    expect(parseMaxMinutesParam('30')).toBe(30)
    expect(parseMaxMinutesParam('4')).toBeNull()
    expect(parseMaxMinutesParam('999')).toBeNull()
    expect(parseMaxMinutesParam('x')).toBeNull()
  })
})

describe('OSRM table', () => {
  const origins = [{ id: 'a', lat: 44.44, lng: 26.09 }, { id: 'b', lat: 44.45, lng: 26.07 }]
  it('builds lng,lat URL with destination last', () => {
    const url = buildOsrmTableUrl('https://router.project-osrm.org', origins, { lat: 44.4268, lng: 26.1025 })
    expect(url).toContain('/table/v1/driving/26.09,44.44;26.07,44.45;26.1025,44.4268')
    expect(url).toContain('sources=0%3B1')
    expect(url).toContain('destinations=2')
  })
  it('parses durations/distances, null stays null', () => {
    const results = parseOsrmTable(
      { code: 'Ok', durations: [[206.5], [null]], distances: [[2123.8], [null]] }, origins)
    expect(results).toEqual([
      { id: 'a', minutes: 3.4, distanceKm: 2.1 },
      { id: 'b', minutes: null, distanceKm: null },
    ])
    expect(parseOsrmTable({ code: 'NoRoute' }, origins)).toBeNull()
    expect(parseOsrmTable(null, origins)).toBeNull()
  })
})

describe('applyCommute', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const results = new Map<string, CommuteResult>([
    ['a', { id: 'a', minutes: 25, distanceKm: 9 }],
    ['b', { id: 'b', minutes: 10, distanceKm: 4 }],
  ])
  it('filters by max, excluding unknown', () => {
    expect(applyCommute(items, results, 20, false).map((i) => i.id)).toEqual(['b'])
  })
  it('sorts ascending, unknown last', () => {
    expect(applyCommute(items, results, null, true).map((i) => i.id)).toEqual(['b', 'a', 'c'])
  })
  it('formats honestly', () => {
    expect(formatCommute({ id: 'a', minutes: 25.4, distanceKm: 9.2 })).toBe('25 min · 9.2 km')
    expect(formatCommute({ id: 'a', minutes: null, distanceKm: null })).toBeNull()
  })
})
