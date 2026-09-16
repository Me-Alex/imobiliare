// @vitest-environment jsdom
import { createStore } from 'zustand/vanilla'
import { beforeEach, expect, it, vi } from 'vitest'
import { createNavigationSlice, type NavigationSlice } from './navigation'
import { openDealRoomForViewing, openViewingDocuments, returnToWorkflow } from '@/lib/document-navigation'

beforeEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/?page=deal-room&deal=old&appointment=old-visit')
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

it('publishes the complete appointment URL before subscribers render the destination', () => {
  const store = createStore<NavigationSlice>(createNavigationSlice)
  const seen: string[] = []
  store.subscribe(() => seen.push(window.location.search))
  const push = vi.spyOn(window.history, 'pushState')
  store.getState().navigateTo('vizionarile-mele', { appointmentId: 'chosen-visit' })
  expect(push).toHaveBeenCalledTimes(1)
  expect(seen).toEqual(['?page=vizionarile-mele&appointment=chosen-visit'])
  expect(window.location.search).toBe(seen[0])
})
it('keeps exact dossier context through the shared document and return actions', () => {
  const { navigateTo } = createStore<NavigationSlice>(createNavigationSlice).getState()
  openViewingDocuments(navigateTo, 'selected-visit', 'selected-deal', { focus: 'advanced' })
  expect(window.location.search).toBe('?page=documente&appointment=selected-visit&deal=selected-deal&focus=advanced')
  returnToWorkflow(navigateTo, 'dashboard')
  expect(window.location.search).toBe('?page=deal-room&appointment=selected-visit&deal=selected-deal')
  openDealRoomForViewing(navigateTo, 'different-visit')
  expect(window.location.search).toBe('?page=deal-room&appointment=different-visit')
})
it('continues clearing account context when navigating to an ordinary destination', () => {
  createStore<NavigationSlice>(createNavigationSlice).getState().navigateTo('proprietati')
  expect(window.location.pathname).toBe('/proprietati')
  expect(window.location.search).toBe('')
})
