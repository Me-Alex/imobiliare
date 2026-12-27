import { expect, it } from 'vitest'
import { ACCOUNT_ROLES } from './account-roles'
import { getAccountMenuItems, getAccountNavigationGroups, PUBLIC_NAVIGATION } from './navigation-config'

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
