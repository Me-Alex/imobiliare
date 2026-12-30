import { describe, expect, it } from 'vitest'
import {
  counterpartPath,
  DICTIONARIES,
  en,
  fillTemplate,
  languageAlternates,
  localeFromDisplayPreferences,
  normalizeLocale,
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
    // 'Calculator'/'Email' are spelled the same in both languages;
    // the price-drop template is placeholders and punctuation only.
    expect(identical).toEqual([
      'nav.calculator',
      'nav.englishSite',
      'alerts.priceDropMessage',
      'prefs.email',
      // Phase 59: role names spelled the same in both languages.
      'account.role.client',
      'account.role.agent',
      'account.role.admin',
    ])
  })

  it('placeholder slots match exactly between locales (Phase 38)', () => {
    const slots = (value: string) =>
      [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
    for (const key of Object.keys(ro) as Array<keyof typeof ro>) {
      expect(slots(en[key]), key).toEqual(slots(ro[key]))
    }
  })

  it('alert/digest chrome exists in both locales (Phase 38)', () => {
    expect(t('en', 'alerts.panelTitle')).toBe('Price alerts')
    expect(t('ro', 'alerts.panelTitle')).toBe('Alerte de preț')
    expect(t('en', 'digest.title')).toContain('7 days')
    expect(t('en', 'alerts.localeHelp')).toContain('saved in your account')
    expect(t('en', 'alerts.localeHelp')).toContain('not machine-translated')
    expect(t('en', 'alerts.localePendingNote')).toContain(
      'after database activation',
    )
  })

  it('account chrome exists in both locales (Phase 59)', () => {
    expect(t('en', 'account.menuTitle')).toBe('Account menu')
    expect(t('ro', 'account.menuTitle')).toBe('Meniul contului')
    expect(t('en', 'account.nav.myViewings.label')).toBe('Viewings')
    expect(t('en', 'account.nav.dealRoom.description')).toContain('next steps')
    expect(t('en', 'account.signOut')).toBe('Sign out')
    expect(t('en', 'profile.title')).toBe('My profile')
    expect(t('en', 'profile.save.dirty')).toContain('unsaved')
    expect(fillTemplate('en', 'profile.accountType', { role: 'Owner' })).toBe(
      'Account type: Owner',
    )
    // Honesty: user/listing content stays Romanian, labelled as such;
    // no claim that account page bodies are translated.
    expect(t('en', 'account.contentNote')).toContain('stay in Romanian')
    expect(t('en', 'account.contentNote')).toContain('not machine-translated')
    expect(t('en', 'account.contentNote')).toContain('may still be in Romanian')
    expect(t('en', 'alerts.localeHelp')).toContain('account menu')
    expect(t('en', 'footer.note')).toContain('rest of the platform is in Romanian')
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

describe('account locale preference (Phase 38)', () => {
  it('only an explicit en opts into English', () => {
    expect(normalizeLocale('en')).toBe('en')
    expect(normalizeLocale('ro')).toBe('ro')
    expect(normalizeLocale('EN')).toBe('ro')
    expect(normalizeLocale(undefined)).toBe('ro')
    expect(normalizeLocale(null)).toBe('ro')
    expect(normalizeLocale(42)).toBe('ro')
  })

  it('reads display_preferences.locale and degrades to romanian', () => {
    expect(localeFromDisplayPreferences({ locale: 'en' })).toBe('en')
    expect(localeFromDisplayPreferences({ locale: 'ro', currency: 'EUR' })).toBe('ro')
    expect(localeFromDisplayPreferences({ currency: 'EUR' })).toBe('ro')
    expect(localeFromDisplayPreferences(null)).toBe('ro')
    expect(localeFromDisplayPreferences('en')).toBe('ro')
    expect(localeFromDisplayPreferences({ locale: ['en'] })).toBe('ro')
  })

  it('fillTemplate fills slots and leaves unknown slots visible', () => {
    expect(
      fillTemplate('en', 'alerts.savedNewTitle', { name: 'Floreasca' }),
    ).toBe('New match for “Floreasca”')
    expect(fillTemplate('en', 'alerts.savedNewTitle', {})).toContain('{name}')
  })
})
