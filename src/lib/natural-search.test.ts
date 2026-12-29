import { describe, expect, it } from 'vitest'
import {
  foldRo, naturalSearchToCatalogState, naturalSearchUrl, parseNaturalSearch,
} from './natural-search'

// Zone vocabulary as the caller supplies it from the real catalog source.
const ZONES = ['Dorobanți', 'Floreasca', 'Militari', 'Drumul Taberei', 'Romană', 'Titan']

describe('parseNaturalSearch', () => {
  it('parses a full Romanian query into catalog filters and URL params', () => {
    const result = parseNaturalSearch(
      'apartament de vânzare în Dorobanți, 3 camere, sub 250.000 euro, minim 80 mp, cu tur virtual',
      ZONES,
    )
    expect(result.filters).toMatchObject({
      selectedZone: 'Dorobanți', selectedType: 'APARTMENT', transaction: 'SALE',
      rooms: 3, priceMax: 250_000, minArea: '80', virtualTourFilter: 'with',
    })
    expect(result.unparsed).toBe('')
    expect(result.chips.map((c) => c.key)).toContain('zone')
    const url = naturalSearchUrl(result)
    expect(url).toContain('zona=Doroban')
    expect(url).toContain('tip=apartament')
    expect(url).toContain('tranzactie=vanzare')
    expect(url).toContain('camere=3')
    expect(url).toContain('pret-max=250000')
    expect(url).toContain('suprafata-min=80')
    expect(url).toContain('tur-virtual=cu')
  })

  it('matches zones and keywords without diacritics', () => {
    const result = parseNaturalSearch('casa de inchiriat in drumul taberei, chirie sub 900 euro', ZONES)
    expect(result.filters.selectedZone).toBe('Drumul Taberei')
    expect(result.filters.selectedType).toBe('HOUSE')
    expect(result.filters.transaction).toBe('RENT')
    expect(result.filters.priceMax).toBe(900)
    expect(foldRo('Șoseaua Țării')).toBe('soseaua tarii')
  })

  it('does not invent zones that were not supplied', () => {
    const result = parseNaturalSearch('apartament în Atlantis', ZONES)
    expect(result.filters.selectedZone).toBe('')
    expect(result.unparsed).toContain('Atlantis')
  })

  it('parses price ranges, k/mii/milioane and decimal amounts', () => {
    expect(parseNaturalSearch('între 100.000 și 200.000 euro', ZONES).filters)
      .toMatchObject({ priceMin: 100_000, priceMax: 200_000 })
    expect(parseNaturalSearch('sub 150k', ZONES).filters.priceMax).toBe(150_000)
    expect(parseNaturalSearch('buget 150 mii euro', ZONES).filters.priceMax).toBe(150_000)
    expect(parseNaturalSearch('până la 1,2 milioane euro', ZONES).filters.priceMax).toBe(1_200_000)
    expect(parseNaturalSearch('peste 100 000 €', ZONES).filters.priceMin).toBe(100_000)
  })

  it('swaps an inverted range with a warning instead of applying it broken', () => {
    const result = parseNaturalSearch('între 200.000 și 100.000 euro', ZONES)
    expect(result.filters).toMatchObject({ priceMin: 100_000, priceMax: 200_000 })
    expect(result.warnings.join(' ')).toContain('inversat')
  })

  it('treats a bare amount with currency as assumed maximum, with a warning', () => {
    const result = parseNaturalSearch('apartament 150.000 euro', ZONES)
    expect(result.filters.priceMax).toBe(150_000)
    expect(result.warnings.join(' ')).toContain('buget maxim')
  })

  it('leaves a bare ambiguous number unparsed', () => {
    const result = parseNaturalSearch('apartament 150', ZONES)
    expect(result.filters.priceMax).toBeNull()
    expect(result.filters.rooms).toBe(0)
    expect(result.unparsed).toContain('150')
  })

  it('does not read area or rooms amounts as prices', () => {
    const result = parseNaturalSearch('minim 70 mp, 3 camere', ZONES)
    expect(result.filters.priceMin).toBe(0)
    expect(result.filters.priceMax).toBeNull()
    expect(result.filters.minArea).toBe('70')
    expect(result.filters.rooms).toBe(3)
  })

  it('refuses bare area (min or max ambiguous) and says so', () => {
    const result = parseNaturalSearch('apartament 70 mp', ZONES)
    expect(result.filters.minArea).toBe('')
    expect(result.filters.maxArea).toBe('')
    expect(result.warnings.join(' ')).toContain('minim 70 mp')
  })

  it('parses word-number rooms and area ranges', () => {
    const result = parseNaturalSearch('trei camere, 70-90 mp', ZONES)
    expect(result.filters.rooms).toBe(3)
    expect(result.filters).toMatchObject({ minArea: '70', maxArea: '90' })
  })

  it('states exact/range rooms degrade to the catalog minimum', () => {
    const exact = parseNaturalSearch('exact 3 camere', ZONES)
    expect(exact.filters.rooms).toBe(3)
    expect(exact.warnings.join(' ')).toContain('exact')
    const range = parseNaturalSearch('2-3 camere', ZONES)
    expect(range.filters.rooms).toBe(2)
    expect(range.warnings.join(' ')).toContain('fără maxim')
  })

  it('does not convert dormitoare to camere', () => {
    const result = parseNaturalSearch('2 dormitoare', ZONES)
    expect(result.filters.rooms).toBe(0)
    expect(result.warnings.join(' ')).toContain('Dormitoare')
    expect(result.unparsed).toContain('dormitoare')
  })

  it('negation is explicitly unsupported except fără tur virtual', () => {
    const negated = parseNaturalSearch('apartament, nu în Militari', ZONES)
    expect(negated.filters.selectedZone).toBe('')
    expect(negated.warnings.join(' ')).toContain('nu e suportată')
    expect(negated.unparsed).toContain('Militari')
    const tour = parseNaturalSearch('fără tur virtual', ZONES)
    expect(tour.filters.virtualTourFilter).toBe('without')
    expect(naturalSearchUrl(tour)).toContain('tur-virtual=fara')
  })

  it('multiple zones: applies none and explains', () => {
    const result = parseNaturalSearch('apartament în Floreasca sau Titan', ZONES)
    expect(result.filters.selectedZone).toBe('')
    expect(result.warnings.join(' ')).toContain('mai multe zone')
  })

  it('conflicting types/budgets keep the first and warn', () => {
    const result = parseNaturalSearch('apartament sau casă, sub 100k, sub 200k', ZONES)
    expect(result.filters.selectedType).toBe('APARTMENT')
    expect(result.filters.priceMax).toBe(100_000)
    expect(result.warnings.length).toBeGreaterThanOrEqual(2)
  })

  it('sector becomes labelled keyword text, not a fake filter', () => {
    const result = parseNaturalSearch('apartament sector 3', ZONES)
    expect(result.filters.searchQuery).toBe('Sector 3')
    expect(result.warnings.join(' ')).toContain('nu e un filtru dedicat')
    expect(naturalSearchUrl(result)).toContain('cautare=Sector+3')
  })

  it('unsupported features stay in the remainder with a warning', () => {
    const result = parseNaturalSearch('apartament cu parcare și balcon în Titan', ZONES)
    expect(result.filters.selectedZone).toBe('Titan')
    expect(result.unparsed).toContain('parcare')
    expect(result.warnings.join(' ')).toContain('Fără filtru dedicat')
    const withText = naturalSearchToCatalogState(result, { includeUnparsedAsText: true })
    expect(withText.searchQuery).toContain('parcare')
    expect(naturalSearchToCatalogState(result).searchQuery).toBe('')
  })

  it('empty and nonsense queries produce no filters', () => {
    expect(parseNaturalSearch('', ZONES).chips).toEqual([])
    const nonsense = parseNaturalSearch('xyzzy plugh', ZONES)
    expect(nonsense.chips).toEqual([])
    expect(nonsense.unparsed).toBe('xyzzy plugh')
  })
})
