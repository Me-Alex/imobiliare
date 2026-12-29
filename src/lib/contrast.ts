/**
 * WCAG 2.x contrast math for design-token spot-checks (Phase 7).
 * Pure helpers so token changes can be verified in unit tests instead
 * of by eye. Colors are sRGB hex (`#rgb` or `#rrggbb`).
 */

export function parseHexColor(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) throw new Error(`Not a hex color: ${hex}`)
  const raw = match[1]!
  const digits = raw.length === 3 ? raw.split('').map((d) => d + d).join('') : raw
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as [number, number, number]
}

function relativeLuminance(hex: string): number {
  const channels = parseHexColor(hex).map((value) => {
    const srgb = value / 255
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

/** Contrast ratio between two hex colors, from 1 (identical) to 21. */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground)
  const b = relativeLuminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/**
 * Composite a translucent foreground (`rgb(r g b / alpha)`, as used by
 * the dark-theme border/input tokens) over an opaque hex background,
 * returning the resulting hex color.
 */
export function compositeOver(foreground: string, background: string): string {
  const match = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([0-9.]+)\s*\)$/.exec(foreground.trim())
  if (!match) throw new Error(`Not an rgb() color with alpha: ${foreground}`)
  const alpha = Number(match[4])
  const bg = parseHexColor(background)
  const mixed = [1, 2, 3].map((i) =>
    Math.round(Number(match[i]) * alpha + bg[i - 1]! * (1 - alpha)),
  )
  return `#${mixed.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
