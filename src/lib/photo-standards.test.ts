import { describe, expect, it } from 'vitest'
import { isLandscape, photoDimensionVerdict, PHOTO_GUIDANCE } from './photo-standards'

describe('photoDimensionVerdict', () => {
  it('warns below the minimum width, accepts at or above it', () => {
    expect(photoDimensionVerdict(640, 480)).toBe('small')
    expect(photoDimensionVerdict(800, 600)).toBe('ok')
    expect(photoDimensionVerdict(4000, 3000)).toBe('ok')
  })
  it('unknown dimensions are not judged', () => {
    expect(photoDimensionVerdict(null, 600)).toBe('unknown')
    expect(photoDimensionVerdict(0, 0)).toBe('unknown')
    expect(photoDimensionVerdict(undefined, undefined)).toBe('unknown')
  })
  it('landscape detection and guidance copy stay in sync with limits', () => {
    expect(isLandscape(1280, 960)).toBe(true)
    expect(isLandscape(960, 1280)).toBe(false)
    expect(PHOTO_GUIDANCE).toContain('1280×960')
    expect(PHOTO_GUIDANCE).toContain('15 fotografii')
  })
})
