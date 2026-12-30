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

it('round-trips two commute destinations with each-mode caps and combined sort', () => {
  const state = {
    ...DEFAULT_CATALOG_STATE,
    sort: 'commuteSumAsc',
    commuteDestination: { lat: 44.4268, lng: 26.1025 },
    commuteMaxMinutes: 20,
    commuteDestination2: { lat: 44.467, lng: 26.099 },
    commuteMaxMinutes2: 30,
    commuteFilterMode: 'each' as const,
  }
  const params = serializeCatalogParams(state)
  expect(params.get('destinatie')).toBe('44.4268,26.1025')
  expect(params.get('destinatie-2')).toBe('44.467,26.099')
  expect(params.get('timp-max')).toBe('20')
  expect(params.get('timp-max-2')).toBe('30')
  expect(params.get('mod-timp')).toBeNull()
  expect(params.get('sortare')).toBe('timp-drum-suma')
  expect(parseCatalogParams(params)).toEqual(state)
})

it('round-trips sum mode as one total cap and drops the per-leg second cap', () => {
  const parsed = parseCatalogParams(new URLSearchParams(
    'destinatie=44.4268,26.1025&destinatie-2=44.467,26.099&mod-timp=suma&timp-max=240&timp-max-2=30&sortare=timp-drum-maxim',
  ))
  expect(parsed.commuteFilterMode).toBe('sum')
  expect(parsed.commuteMaxMinutes).toBe(240)
  expect(parsed.commuteMaxMinutes2).toBeNull()
  expect(parsed.sort).toBe('commuteMaxAsc')
  const params = serializeCatalogParams(parsed)
  expect(params.get('mod-timp')).toBe('suma')
  expect(params.get('timp-max-2')).toBeNull()
  expect(parseCatalogParams(params)).toEqual(parsed)
})

it('keeps single-destination links working and promotes a lone destinatie-2', () => {
  const single = parseCatalogParams(new URLSearchParams(
    'destinatie=44.4268,26.1025&timp-max=30&sortare=timp-drum',
  ))
  expect(single.commuteDestination).toEqual({ lat: 44.4268, lng: 26.1025 })
  expect(single.commuteDestination2).toBeNull()
  expect(single.commuteMaxMinutes).toBe(30)
  expect(single.sort).toBe('commuteAsc')

  const promoted = parseCatalogParams(new URLSearchParams(
    'destinatie-2=44.467,26.099&timp-max-2=25&mod-timp=suma&sortare=timp-drum-2',
  ))
  expect(promoted.commuteDestination).toEqual({ lat: 44.467, lng: 26.099 })
  expect(promoted.commuteDestination2).toBeNull()
  expect(promoted.commuteMaxMinutes).toBe(25)
  expect(promoted.commuteFilterMode).toBe('each')
  expect(promoted.sort).toBe('commuteAsc')
})

it('falls back honestly when combined commute params lack the second destination', () => {
  const parsed = parseCatalogParams(new URLSearchParams(
    'destinatie=44.4268,26.1025&mod-timp=suma&timp-max=240&sortare=timp-drum-suma',
  ))
  expect(parsed.commuteFilterMode).toBe('each')
  expect(parsed.commuteMaxMinutes).toBeNull()
  expect(parsed.sort).toBe('commuteAsc')
  const noDestination = parseCatalogParams(new URLSearchParams('sortare=timp-drum-maxim&timp-max=30'))
  expect(noDestination.sort).toBe('')
  expect(noDestination.commuteMaxMinutes).toBeNull()
})
