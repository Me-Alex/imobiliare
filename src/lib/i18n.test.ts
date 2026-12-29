import { describe, expect, it } from 'vitest'
import {
  counterpartPath,
  DICTIONARIES,
  en,
  languageAlternates,
  ro,
  t,
} from './i18n'

describe('dictionary parity', () => {
  it('english keys exactly match romanian keys for covered chrome', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ro).sort())
  })

  it('no chrome string is empty in either locale', () => {
    for (const dictionary of Object.values(DICTIONARIES)) {
      for (const [key, value] of Object.entries(dictionary)) {
        expect(value.trim(), key).not.toBe('')
      }
    }
  })

  it('english chrome is actually translated, not copied romanian', () => {
    // Proper nouns / identical words are fine; the bulk must differ.
    const identical = Object.keys(ro).filter(
      (key) => ro[key as keyof typeof ro] === en[key as keyof typeof en],
    )
    // 'Calculator' is spelled the same in Romanian and English.
    expect(identical).toEqual(['nav.calculator', 'nav.englishSite'])
  })

  it('listing-content honesty note exists in both locales', () => {
    expect(t('en', 'content.listingLanguageNote')).toContain('not machine-translated')
    expect(t('ro', 'content.listingLanguageNote')).toContain('nu sunt traduse automat')
  })
})

describe('counterpartPath', () => {
  it('maps covered route pairs both ways', () => {
    expect(counterpartPath('/', 'en')).toBe('/en')
    expect(counterpartPath('/en', 'ro')).toBe('/')
    expect(counterpartPath('/proprietati', 'en')).toBe('/en/properties')
    expect(counterpartPath('/en/properties', 'ro')).toBe('/proprietati')
    expect(counterpartPath('/proprietati/', 'en')).toBe('/en/properties')
  })

  it('maps listing detail slugs', () => {
    expect(counterpartPath('/proprietati/apartament-test', 'en')).toBe(
      '/en/properties/apartament-test',
    )
    expect(counterpartPath('/en/properties/apartament-test', 'ro')).toBe(
      '/proprietati/apartament-test',
    )
  })

  it('maps zone and calculator pairs both ways (Phase 10 slice 2)', () => {
    expect(counterpartPath('/zone', 'en')).toBe('/en/zones')
    expect(counterpartPath('/en/zones', 'ro')).toBe('/zone')
    expect(counterpartPath('/zone/floreasca', 'en')).toBe('/en/zones/floreasca')
    expect(counterpartPath('/en/zones/floreasca', 'ro')).toBe('/zone/floreasca')
    expect(counterpartPath('/calculator-ipotecar', 'en')).toBe('/en/calculator')
    expect(counterpartPath('/en/calculator', 'ro')).toBe('/calculator-ipotecar')
  })

  it('uncovered routes fall back to the other locale home, never a 404 guess', () => {
    expect(counterpartPath('/cont/documente', 'en')).toBe('/en')
    expect(counterpartPath('/agenti', 'en')).toBe('/en')
  })

  it('zone and calculator chrome exists in both locales', () => {
    expect(t('en', 'zones.insufficient')).toContain('Insufficient')
    expect(t('ro', 'zones.insufficient')).toContain('insuficiente')
    expect(t('en', 'calculator.partial')).toContain('partial')
    expect(t('en', 'calculator.lead')).toContain('invent no fees')
  })
})

describe('languageAlternates', () => {
  it('emits ro, en and x-default pointing at romanian', () => {
    expect(languageAlternates('/', '/en')).toEqual({
      languages: { ro: '/', en: '/en', 'x-default': '/' },
    })
    expect(languageAlternates('/proprietati', '/en/properties').languages.en).toBe(
      '/en/properties',
    )
  })
})
