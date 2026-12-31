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

import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  assessPhotoReadiness,
  PHOTO_SHOOT_CHECKLIST,
} from './photo-standards'

describe('photography preparation (Phase 84)', () => {
  it('checklist covers rights, light, coverage, cover and technical limits', () => {
    const ids = PHOTO_SHOOT_CHECKLIST.map((step) => step.id)
    expect(ids).toEqual(['drepturi', 'lumina', 'ordine', 'acoperire', 'coperta', 'detalii', 'tehnic'])
    const text = PHOTO_SHOOT_CHECKLIST.map((step) => `${step.title} ${step.detail}`).join(' ')
    expect(text).toContain('Fără fotografii stock')
    expect(text).toContain('1280×960')
    expect(text).not.toMatch(/unsplash|pexels|pixabay/i)
  })

  it('readiness warns on none/few/many/stock/small/portrait, unknowns stated', () => {
    expect(assessPhotoReadiness({ photoCount: 0, hasCover: false }).warnings[0]?.id).toBe('photos:none')
    expect(assessPhotoReadiness({ photoCount: 3, hasCover: true }).warnings.map((w) => w.id)).toContain('photos:few')
    expect(assessPhotoReadiness({ photoCount: 16, hasCover: true }).warnings.map((w) => w.id)).toContain('photos:many')
    expect(assessPhotoReadiness({ photoCount: 6, hasCover: true, coverSuspectedStock: true }).warnings.map((w) => w.id)).toContain('photos:stock-cover')
    const mixed = assessPhotoReadiness({
      photoCount: 6,
      hasCover: true,
      dimensions: [{ width: 640, height: 480 }, { width: 960, height: 1280 }, null],
    })
    expect(mixed.warnings.map((w) => w.id)).toEqual(expect.arrayContaining(['photos:small', 'photos:portrait']))
    expect(mixed.unknown.join(' ')).toContain('2 din 6')
    const ready = assessPhotoReadiness({
      photoCount: 8,
      hasCover: true,
      dimensions: Array.from({ length: 8 }, () => ({ width: 1600, height: 1200 })),
    })
    expect(ready.ready).toBe(true)
    expect(ready.unknown.join(' ')).toContain('nu poate fi verificat automat')
  })

  it('guard: preparation doc exists, indexed, and contains no stock imagery', () => {
    const root = process.cwd()
    const doc = readFileSync(path.join(root, 'docs/photography-preparation.md'), 'utf8')
    expect(doc).not.toMatch(/unsplash|pexels|pixabay/i)
    expect(doc).toContain('nu se înlocuiește')
    const index = readFileSync(path.join(root, 'docs/README.md'), 'utf8')
    expect(index).toContain('photography-preparation.md')
  })
})
