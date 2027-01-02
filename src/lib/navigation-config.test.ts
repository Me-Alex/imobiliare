import { describe, expect, it } from 'vitest'
import type { AccountRole } from './account-roles'
import {
  getAccountMenuItems,
  getAccountNavigationGroups,
  getRoleSteps,
  getWorkspaceNavigation,
} from './navigation-config'
import { getAccountProcessSteps } from './account-guidance'

const roles: AccountRole[] = ['CLIENT', 'OWNER', 'AGENT', 'ADMIN']
const emptySnapshot = {
  favorites: 0,
  activeViewings: 0,
  openRequirements: 0,
  propertyCount: 0,
  totalViews: 0,
  leadCount: 0,
  activeDeals: 0,
}

describe('account navigation', () => {
  for (const role of roles) {
    it(`keeps one ${role} menu, matching step numbers, and Monede only in the account menu`, () => {
      const menu = getAccountMenuItems(role)
      const workspace = getWorkspaceNavigation(role)
      const steps = getRoleSteps(role)
      const process = getAccountProcessSteps(role, emptySnapshot)
      const pages = menu.map((item) => item.page)

      expect(pages.filter((page) => page === 'monede')).toHaveLength(1)
      expect(menu.at(-1)?.page).toBe('monede')
      expect(workspace.some((item) => item.page === 'monede')).toBe(false)
      expect(process.some((step) => step.page === 'monede')).toBe(false)
      expect(steps.map((step) => step.step)).toEqual(process.map((_, index) => index + 1))
      expect(steps.map((step) => step.shortLabel)).toEqual(process.map((step) => step.label))
      expect(workspace.filter((item) => item.step).map((item) => item.step)).toEqual(
        steps.map((step) => step.step),
      )
      expect(new Set(pages).size).toBe(pages.length)

      const groups = getAccountNavigationGroups(role)
      expect(groups.flatMap((group) => group.items.map((item) => item.page)).sort()).toEqual(
        [...pages].sort(),
      )
      expect(groups.at(-1)?.items.map((item) => item.page)).toEqual(['profil', 'monede'])
    })
  }
})
