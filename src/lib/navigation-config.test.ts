import { expect, it } from 'vitest'
import { ACCOUNT_ROLES } from './account-roles'
import { getAccountMenuItems, getAccountNavigationGroups, getWorkspaceNavigation, PUBLIC_NAVIGATION } from './navigation-config'

it('public navigation is five intent items with calculator and evaluare first-class', () => {
  expect(PUBLIC_NAVIGATION.length).toBeLessThanOrEqual(5)
  const pages = PUBLIC_NAVIGATION.flatMap((item) => [item.page, ...(item.children?.map((child) => child.page) ?? [])])
  expect(pages).toContain('calculator')
  expect(pages).toContain('evaluare')
  expect(pages).toContain('contact')
})

it('account navigation is at most six items per role, recompense nested under profil', () => {
  for (const role of ACCOUNT_ROLES) {
    const items = getAccountMenuItems(role)
    expect(items.length, role).toBeLessThanOrEqual(6)
    expect(items.map((item) => item.page), role).not.toContain('monede')
    expect(items.map((item) => item.page), role).not.toContain('documente')
    const grouped = getAccountNavigationGroups(role).flatMap((group) => group.items)
    expect([...grouped.map((item) => item.page)].sort(), role).toEqual([...items.map((item) => item.page)].sort())
  }
})

it('account navigation resolves per locale, romanian by default (Phase 59)', () => {
  for (const role of ACCOUNT_ROLES) {
    const roItems = getAccountMenuItems(role)
    const enItems = getAccountMenuItems(role, 'en')
    expect(enItems.map((item) => item.page), role).toEqual(roItems.map((item) => item.page))
    for (const [index, item] of enItems.entries()) {
      expect(item.label, `${role}:${item.page}`).not.toBe('')
      expect(item.description, `${role}:${item.page}`).not.toBe('')
      // Every label/description is actually translated, not copied.
      expect(item.label, `${role}:${item.page}`).not.toBe(roItems[index]?.label)
      expect(item.description, `${role}:${item.page}`).not.toBe(roItems[index]?.description)
    }
    expect(getAccountNavigationGroups(role, 'en').map((group) => group.label)).not.toEqual(
      getAccountNavigationGroups(role).map((group) => group.label),
    )
    expect(getWorkspaceNavigation(role, 'en').map((item) => item.label)).toEqual(
      enItems.map((item) => item.label),
    )
  }
  expect(getAccountMenuItems('CLIENT', 'en').map((item) => item.label)).toContain('Viewings')
  expect(getAccountMenuItems('CLIENT').map((item) => item.label)).toContain('Vizionări')
})
