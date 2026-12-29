/**
 * App-icon geometry (Phase 8 slice 2, revised) — the existing
 * public/logo.svg mark (ink rounded square, white Z form, viewBox
 * 30x30) scaled to icon sizes. Icons are rendered at runtime via
 * next/og ImageResponse (src/lib/app-icon-image.tsx) instead of
 * committed PNG binaries, so the repository carries no binary icon
 * assets and a logo change is a geometry edit here, not a re-export.
 * No new logo is invented; these are the logo.svg shapes verbatim.
 */

export const ICON_INK = '#1d1a15'
export const ICON_PAPER = '#faf6ef'
export const ICON_MARK = '#ffffff'

/** White Z-form polygons in logo.svg viewBox (30x30) coordinates. */
export const ICON_SHAPES: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  // Top bar
  [[15.47, 7.1], [14.17, 8.95], [13.27, 9.42], [6.17, 9.42], [6.16, 7.1]],
  // Diagonal
  [[24.3, 7.1], [13.14, 22.91], [5.7, 22.91], [16.86, 7.1]],
  // Bottom bar
  [[14.53, 22.91], [15.84, 21.05], [16.74, 20.58], [23.83, 20.58], [23.83, 22.91]],
]

export interface IconGeometry {
  size: number
  /** Ink square inset from each edge (0 = full bleed). */
  inset: number
  /** Corner radius of the ink square. */
  radius: number
  /** Background behind the ink square; null = transparent. */
  background: string | null
  /** Polygon point strings in output-pixel coordinates. */
  polygons: string[]
}

/**
 * Maskable/apple icons: full-bleed ink with the mark inside the safe
 * zone (14% inset), paper behind nothing — the platform applies its
 * own mask. Standard icons: transparent corners, rounded ink square
 * spanning the full canvas, matching logo.svg proportions (r = 4/30).
 */
export function iconGeometry(size: number, maskable = false): IconGeometry {
  const inset = maskable ? size * 0.14 : 0
  const span = size - inset * 2
  const polygons = ICON_SHAPES.map((shape) =>
    shape
      .map(([x, y]) => `${(inset + (span * x) / 30).toFixed(2)},${(inset + (span * y) / 30).toFixed(2)}`)
      .join(' '),
  )
  return {
    size,
    inset,
    radius: maskable ? 0 : size * (4 / 30),
    background: maskable ? ICON_INK : null,
    polygons,
  }
}
