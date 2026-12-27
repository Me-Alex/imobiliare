import { expect, it } from 'vitest'
import { CANONICAL_PAGE_PATHS, getPageDestination, getPageForPath, legacyPageRedirect } from './route-config'
import { PAGE_KEYS } from '@/store/slices/navigation'

it('gives every page key a clean canonical path without ?page=', () => {
  for (const page of PAGE_KEYS) {
    const destination = getPageDestination(page)
    expect(destination.startsWith('/'), page).toBe(true)
    expect(destination, page).not.toContain('page=')
  }
  expect(CANONICAL_PAGE_PATHS.calculator).toBe('/calculator-ipotecar')
  expect(CANONICAL_PAGE_PATHS.dashboard).toBe('/cont')
  expect(CANONICAL_PAGE_PATHS['deal-room']).toBe('/cont/tranzactii')
  expect(CANONICAL_PAGE_PATHS.monede).toBe('/cont/profil/recompense')
})

it('maps clean paths back to page keys', () => {
  expect(getPageForPath('/')).toBe('acasa')
  expect(getPageForPath('/proprietati')).toBe('proprietati')
  expect(getPageForPath('/cont/vizionari/')).toBe('vizionarile-mele')
  expect(getPageForPath('/admin')).toBe('admin')
  expect(getPageForPath('/nu-exista')).toBeUndefined()
})

it('redirects legacy ?page= links preserving other params and hash', () => {
  expect(legacyPageRedirect(new URL('https://example.test/?page=calculator')))
    .toBe('/calculator-ipotecar')
  expect(legacyPageRedirect(new URL('https://example.test/?page=documente&appointment=a&deal=d&focus=advanced')))
    .toBe('/cont/documente?appointment=a&deal=d&focus=advanced')
  expect(legacyPageRedirect(new URL('https://example.test/?page=login&auth_callback=google&code=abc#access_token=xyz')))
    .toBe('/login?auth_callback=google&code=abc#access_token=xyz')
  expect(legacyPageRedirect(new URL('https://example.test/?page=proprietati&zona=Pipera')))
    .toBe('/proprietati?zona=Pipera')
})

it('redirects legacy property links to the slug route', () => {
  expect(legacyPageRedirect(new URL('https://example.test/?property=apartament-pipera')))
    .toBe('/proprietati/apartament-pipera')
})

it('leaves clean and unknown URLs alone', () => {
  expect(legacyPageRedirect(new URL('https://example.test/proprietati?zona=Pipera'))).toBeNull()
  expect(legacyPageRedirect(new URL('https://example.test/?page=nu-exista'))).toBeNull()
  expect(legacyPageRedirect(new URL('https://example.test/'))).toBeNull()
})
