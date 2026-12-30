import { describe, expect, it } from 'vitest'
import {
  applyCommute, applyCommuteMulti, buildOsrmTableUrl, combinedCommuteMinutes,
  commuteFilterDescription, commuteSortDescription, commuteSortModeForSort,
  formatCommute, isCommuteSort, parseCommuteFilterModeParam,
  parseDestinationParam, parseMaxMinutesParam, parseOsrmTable,
  serializeDestinationParam, COMMUTE_MAX_SUM_MINUTES,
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

describe('two destinations (Phase 58)', () => {
  const origins = [{ id: 'a', lat: 44.44, lng: 26.09 }, { id: 'b', lat: 44.45, lng: 26.07 }]
  const dest1 = { lat: 44.4268, lng: 26.1025 }
  const dest2 = { lat: 44.467, lng: 26.099 }

  it('builds one table URL with both destination columns', () => {
    const url = buildOsrmTableUrl('https://router.project-osrm.org', origins, dest1, dest2)
    expect(url).toContain('/table/v1/driving/26.09,44.44;26.07,44.45;26.1025,44.4268;26.099,44.467')
    expect(url).toContain('destinations=2%3B3')
    // Single-destination URL is unchanged (back-compat).
    expect(buildOsrmTableUrl('https://router.project-osrm.org', origins, dest1))
      .toContain('destinations=2&')
  })

  it('parses each destination column independently, null per leg', () => {
    const table = {
      code: 'Ok',
      durations: [[600, 1200], [900, null]],
      distances: [[5000, 9000], [7000, null]],
    }
    expect(parseOsrmTable(table, origins, 0)).toEqual([
      { id: 'a', minutes: 10, distanceKm: 5 },
      { id: 'b', minutes: 15, distanceKm: 7 },
    ])
    expect(parseOsrmTable(table, origins, 1)).toEqual([
      { id: 'a', minutes: 20, distanceKm: 9 },
      { id: 'b', minutes: null, distanceKm: null },
    ])
  })

  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  const first = new Map<string, CommuteResult>([
    ['a', { id: 'a', minutes: 10, distanceKm: 5 }],
    ['b', { id: 'b', minutes: 25, distanceKm: 9 }],
    ['c', { id: 'c', minutes: 12, distanceKm: 6 }],
  ])
  const second = new Map<string, CommuteResult>([
    ['a', { id: 'a', minutes: 30, distanceKm: 12 }],
    ['b', { id: 'b', minutes: 8, distanceKm: 3 }],
    ['c', { id: 'c', minutes: null, distanceKm: null }],
  ])

  it('each-mode filters both legs within their own caps, unknown excluded only when capped', () => {
    expect(applyCommuteMulti(items, first, second, { maxMinutes: 20, maxMinutes2: 35 })
      .map((i) => i.id)).toEqual(['a'])
    // Cap only on destination 1: c survives despite no route to destination 2.
    expect(applyCommuteMulti(items, first, second, { maxMinutes: 20 })
      .map((i) => i.id)).toEqual(['a', 'c'])
    expect(applyCommuteMulti(items, first, second, { maxMinutes: null, maxMinutes2: 10 })
      .map((i) => i.id)).toEqual(['b'])
  })

  it('sum-mode filters on the combined total and excludes unknown legs', () => {
    // a: 40, b: 33, c: unknown leg, d: no results.
    expect(applyCommuteMulti(items, first, second,
      { maxMinutes: 35, filterMode: 'sum' }).map((i) => i.id)).toEqual(['b'])
    expect(applyCommuteMulti(items, first, second,
      { maxMinutes: 40, filterMode: 'sum' }).map((i) => i.id)).toEqual(['a', 'b'])
  })

  it('sorts by leg, sum and worst leg, unknown criterion last', () => {
    const ids = (sortMode: 'first' | 'second' | 'sum' | 'max') =>
      applyCommuteMulti(items, first, second, { maxMinutes: null, sortMode }).map((i) => i.id)
    expect(ids('first')).toEqual(['a', 'c', 'b', 'd'])
    expect(ids('second')).toEqual(['b', 'a', 'c', 'd'])
    expect(ids('sum')).toEqual(['b', 'a', 'c', 'd'])
    expect(ids('max')).toEqual(['b', 'a', 'c', 'd'])
  })

  it('combined minutes never estimates from one leg', () => {
    expect(combinedCommuteMinutes(first.get('c'), second.get('c'), 'sum')).toBeNull()
    expect(combinedCommuteMinutes(first.get('c'), second.get('c'), 'max')).toBeNull()
    expect(combinedCommuteMinutes(first.get('a'), second.get('a'), 'sum')).toBe(40)
    expect(combinedCommuteMinutes(first.get('a'), second.get('a'), 'max')).toBe(30)
    expect(combinedCommuteMinutes(undefined, second.get('a'), 'second')).toBe(30)
  })

  it('maps catalog sorts and filter-mode params, discloses the active filter', () => {
    expect(commuteSortModeForSort('commuteAsc')).toBe('first')
    expect(commuteSortModeForSort('commute2Asc')).toBe('second')
    expect(commuteSortModeForSort('commuteSumAsc')).toBe('sum')
    expect(commuteSortModeForSort('commuteMaxAsc')).toBe('max')
    expect(commuteSortModeForSort('priceAsc')).toBeNull()
    expect(isCommuteSort('commuteSumAsc')).toBe(true)
    expect(isCommuteSort('newest')).toBe(false)
    expect(parseCommuteFilterModeParam('suma')).toBe('sum')
    expect(parseCommuteFilterModeParam('fiecare')).toBe('each')
    expect(parseCommuteFilterModeParam('altceva')).toBe('each')
    expect(commuteFilterDescription(true, 'sum', 45, null)).toContain('suma timpilor')
    expect(commuteFilterDescription(true, 'each', 20, 30)).toContain('destinația 2 în cel mult 30 min')
    expect(commuteFilterDescription(false, 'each', null, null)).toBeNull()
    expect(commuteSortDescription('max')).toContain('cel mai lung')
  })

  it('bounds the sum cap at twice the single cap', () => {
    expect(parseMaxMinutesParam('240', COMMUTE_MAX_SUM_MINUTES)).toBe(240)
    expect(parseMaxMinutesParam('240')).toBeNull()
    expect(parseMaxMinutesParam('361', COMMUTE_MAX_SUM_MINUTES)).toBeNull()
  })
})
