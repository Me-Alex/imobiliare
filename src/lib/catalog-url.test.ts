import { expect, it } from 'vitest'
import { buildCatalogUrl, DEFAULT_CATALOG_STATE, parseCatalogParams, serializeCatalogParams } from './catalog-url'

it('round-trips a full catalog state through Romanian params', () => {
  const state = {
    ...DEFAULT_CATALOG_STATE,
    searchQuery: 'lângă parc',
    selectedZone: 'Dorobanti',
    selectedType: 'APARTMENT',
    transaction: 'SALE',
    priceRange: [100_000, 300_000] as [number, number | null],
    rooms: 3,
    minArea: '70',
    maxArea: '120',
    featuredOnly: true,
    virtualTourFilter: 'with' as const,
    sort: 'priceAsc',
    mapViewMode: true,
  }
  const params = serializeCatalogParams(state)
  expect(params.get('tranzactie')).toBe('vanzare')
  expect(params.get('tip')).toBe('apartament')
  expect(params.get('vizualizare')).toBe('harta')
  expect(parseCatalogParams(params)).toEqual(state)
})

it('omits defaults and builds clean catalog links', () => {
  expect(buildCatalogUrl({})).toBe('/proprietati')
  expect(buildCatalogUrl({ selectedZone: 'Pipera', rooms: 2, selectedType: 'APARTMENT' }))
    .toBe('/proprietati?zona=Pipera&tip=apartament&camere=2')
  expect(buildCatalogUrl({ transaction: 'RENT', selectedZone: 'Floreasca' }))
    .toBe('/proprietati?zona=Floreasca&tranzactie=inchiriere')
})

it('parses list view and tolerates invalid values', () => {
  const parsed = parseCatalogParams(new URLSearchParams(
    'vizualizare=lista&camere=abc&pret-min=-5&tip=castel&tranzactie=schimb&sortare=random&tur-virtual=poate',
  ))
  expect(parsed.viewMode).toBe('list')
  expect(parsed.mapViewMode).toBe(false)
  expect(parsed.rooms).toBe(0)
  expect(parsed.priceRange).toEqual([0, null])
  expect(parsed.selectedType).toBe('')
  expect(parsed.transaction).toBe('')
  expect(parsed.sort).toBe('')
  expect(parsed.virtualTourFilter).toBe('all')
})

it('also accepts internal enum values', () => {
  const parsed = parseCatalogParams(new URLSearchParams('tip=HOUSE&tranzactie=RENT&sortare=priceDesc'))
  expect(parsed.selectedType).toBe('HOUSE')
  expect(parsed.transaction).toBe('RENT')
  expect(parsed.sort).toBe('priceDesc')
})

it('round-trips split view with bounds and radius area search', () => {
  const state = {
    ...DEFAULT_CATALOG_STATE,
    splitViewMode: true,
    mapBounds: { south: 44.45, west: 26.07, north: 44.5, east: 26.12 },
    mapRadius: { lat: 44.467, lng: 26.099, km: 2 },
  }
  const params = serializeCatalogParams(state)
  expect(params.get('vizualizare')).toBe('impartit')
  expect(params.get('zona-vizibila')).toBe('44.45,26.07,44.5,26.12')
  expect(params.get('raza')).toBe('44.467,26.099,2')
  expect(parseCatalogParams(params)).toEqual(state)
})

it('keeps legacy harta/lista links working and rejects invalid area params', () => {
  expect(parseCatalogParams(new URLSearchParams('vizualizare=harta')).mapViewMode).toBe(true)
  expect(parseCatalogParams(new URLSearchParams('vizualizare=split')).splitViewMode).toBe(true)
  const invalid = parseCatalogParams(new URLSearchParams(
    'zona-vizibila=44.5,26.12,44.45,26.07&raza=44.467,26.099,999',
  ))
  expect(invalid.mapBounds).toBeNull()
  expect(invalid.mapRadius).toBeNull()
  expect(parseCatalogParams(new URLSearchParams('zona-vizibila=abc')).mapBounds).toBeNull()
})
