import { describe, expect, it } from 'vitest'
import { protectedPageForPath } from './auth-gate'

describe('protectedPageForPath', () => {
  it('maps account and admin paths to their return-target page', () => {
    expect(protectedPageForPath('/cont')).toBe('dashboard')
    expect(protectedPageForPath('/cont/vizionari')).toBe('vizionarile-mele')
    expect(protectedPageForPath('/cont/tranzactii/abc')).toBe('deal-room')
    expect(protectedPageForPath('/admin')).toBe('admin')
    expect(protectedPageForPath('/admin/proprietati')).toBe('admin')
  })

  it('leaves public paths ungated', () => {
    expect(protectedPageForPath('/')).toBeNull()
    expect(protectedPageForPath('/proprietati')).toBeNull()
    expect(protectedPageForPath('/login')).toBeNull()
    expect(protectedPageForPath('/conturi')).toBeNull()
  })
})
