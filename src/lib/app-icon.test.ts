import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ICON_INK, ICON_SHAPES, iconGeometry } from './app-icon'

describe('app icon geometry', () => {
  it('standard icon: full-canvas rounded square, transparent corners', () => {
    const geo = iconGeometry(512)
    expect(geo.inset).toBe(0)
    expect(geo.background).toBeNull()
    expect(geo.radius).toBeCloseTo(512 * (4 / 30))
    expect(geo.polygons).toHaveLength(ICON_SHAPES.length)
  })

  it('maskable icon: full-bleed ink, mark inside the safe zone', () => {
    const geo = iconGeometry(512, true)
    expect(geo.background).toBe(ICON_INK)
    expect(geo.radius).toBe(0)
    expect(geo.inset).toBeCloseTo(512 * 0.14)
    // Every mark point stays within the central safe zone.
    for (const polygon of geo.polygons) {
      for (const pair of polygon.split(' ')) {
        const [x, y] = pair.split(',').map(Number)
        expect(x).toBeGreaterThanOrEqual(geo.inset)
        expect(y).toBeGreaterThanOrEqual(geo.inset)
        expect(x).toBeLessThanOrEqual(512 - geo.inset)
        expect(y).toBeLessThanOrEqual(512 - geo.inset)
      }
    }
  })

  it('scales linearly with size', () => {
    const small = iconGeometry(192)
    const large = iconGeometry(512)
    const first = (g: typeof small) => g.polygons[0]?.split(' ')[0]?.split(',').map(Number) ?? []
    const [sx, sy] = first(small)
    const [lx, ly] = first(large)
    expect(lx).toBeCloseTo(((sx ?? 0) * 512) / 192, 1)
    expect(ly).toBeCloseTo(((sy ?? 0) * 512) / 192, 1)
  })

  it('no committed PNG icons or generator script remain', () => {
    for (const path of [
      'public/icons/icon-192.png',
      'public/icons/icon-512.png',
      'public/icons/icon-maskable-512.png',
      'public/icons/apple-touch-icon.png',
      'scripts/generate-icons.py',
    ]) {
      expect(existsSync(join(process.cwd(), path)), path).toBe(false)
    }
    // Manifest still points at the (now route-handler) icon URLs.
    const manifest = readFileSync(join(process.cwd(), 'src/app/manifest.ts'), 'utf8')
    expect(manifest).toContain("'/icons/icon-192.png'")
    expect(manifest).toContain("'/icons/icon-maskable-512.png'")
  })
})
