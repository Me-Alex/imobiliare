import { describe, expect, it } from 'vitest'
import {
  buildFormErrorSummary,
  buildMapListAlternative,
  parseReducedDataPreference,
  resolveReducedData,
  serializeReducedDataPreference,
  type MapListProperty,
} from './accessibility'
import { contrastRatio } from './contrast'

describe('buildFormErrorSummary (Phase 28)', () => {
  const labels = { name: 'Nume', email: 'Email', message: 'Mesaj' }

  it('orders by label order and skips empty messages', () => {
    expect(
      buildFormErrorSummary(
        { message: { message: 'Prea scurt.' }, name: { message: '  Obligatoriu. ' }, email: {} },
        labels,
      ),
    ).toEqual([
      { field: 'name', label: 'Nume', message: 'Obligatoriu.' },
      { field: 'message', label: 'Mesaj', message: 'Prea scurt.' },
    ])
  })

  it('accepts plain-string errors and never drops unknown fields', () => {
    expect(buildFormErrorSummary({ email: 'Invalid.', server: 'Eroare.' }, labels)).toEqual([
      { field: 'email', label: 'Email', message: 'Invalid.' },
      { field: 'server', label: 'server', message: 'Eroare.' },
    ])
  })

  it('returns an empty summary when nothing failed', () => {
    expect(buildFormErrorSummary({}, labels)).toEqual([])
    expect(buildFormErrorSummary({ name: { message: '   ' } }, labels)).toEqual([])
  })
})

describe('reduced data resolution (Phase 28)', () => {
  it('manual choice wins over Save-Data in both directions', () => {
    expect(resolveReducedData({ manual: true, saveData: false })).toEqual({ enabled: true, source: 'manual' })
    expect(resolveReducedData({ manual: false, saveData: true })).toEqual({ enabled: false, source: 'manual' })
  })

  it('respects Save-Data only when there is no manual choice', () => {
    expect(resolveReducedData({ manual: null, saveData: true })).toEqual({ enabled: true, source: 'save-data' })
    expect(resolveReducedData({ manual: null, saveData: false })).toEqual({ enabled: false, source: 'default' })
    expect(resolveReducedData({ manual: null, saveData: undefined })).toEqual({ enabled: false, source: 'default' })
  })

  it('round-trips the stored preference and rejects garbage', () => {
    expect(parseReducedDataPreference(serializeReducedDataPreference(true))).toBe(true)
    expect(parseReducedDataPreference(serializeReducedDataPreference(false))).toBe(false)
    expect(serializeReducedDataPreference(null)).toBeNull()
    expect(parseReducedDataPreference('yes')).toBeNull()
    expect(parseReducedDataPreference(null)).toBeNull()
    expect(parseReducedDataPreference(undefined)).toBeNull()
  })
})

const property = (over: Partial<MapListProperty>): MapListProperty => ({
  id: 'p1',
  slug: 'p1',
  title: 'Apartament',
  zone: 'Floreasca',
  price: 100_000,
  currency: 'EUR',
  lat: 44.46,
  lng: 26.1,
  ...over,
})

describe('buildMapListAlternative (Phase 28)', () => {
  const properties = [
    property({ id: 'a', slug: 'a', title: 'Zebra House', zone: 'Băneasa' }),
    property({ id: 'b', slug: 'b', title: 'Alpha Flat', zone: 'Floreasca', isDemo: true }),
    property({ id: 'c', slug: 'c', title: 'Beta Flat', zone: 'Floreasca', lat: null, lng: null }),
    property({ id: 'd', slug: 'd', title: 'Gamma', zone: '  ' }),
  ]

  it('sorts by zone then title, counts zones, keeps coordinate-less listings listed', () => {
    const result = buildMapListAlternative(properties)
    expect(result.entries.map((entry) => entry.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(result.zones).toEqual([
      { zone: 'Băneasa', count: 1 },
      { zone: 'Floreasca', count: 2 },
      { zone: 'Zonă nespecificată', count: 1 },
    ])
    expect(result.withoutCoordinates).toBe(1)
    expect(result.entries.find((entry) => entry.id === 'c')?.coordinates).toBeNull()
    expect(result.entries.find((entry) => entry.id === 'b')?.isDemo).toBe(true)
  })

  it('filters by zone and diacritic-insensitive search, and caps with a total', () => {
    expect(buildMapListAlternative(properties, { zone: 'Floreasca' }).totalMatches).toBe(2)
    expect(buildMapListAlternative(properties, { query: 'baneasa' }).entries.map((e) => e.id)).toEqual(['a'])
    const capped = buildMapListAlternative(properties, { limit: 2 })
    expect(capped.entries).toHaveLength(2)
    expect(capped.totalMatches).toBe(4)
  })
})

describe('map pin contrast (Phase 28 audit, via existing contrast helpers)', () => {
  // Colors copied from property-map-view pin/cluster/popup HTML.
  it('pin, highlighted pin, cluster and Demo badge text meet WCAG AA 4.5:1', () => {
    expect(contrastRatio('#1d1a15', '#fffdf8')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#faf6ef', '#1d1a15')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#faf6ef', '#145c3f')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#ffffff', '#b45309')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#5f574b', '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })
})
