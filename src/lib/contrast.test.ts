import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { compositeOver, contrastRatio, parseHexColor } from './contrast'

/**
 * Contrast spot-checks against the real design tokens in globals.css
 * (Phase 7). Text pairs must meet WCAG AA 4.5:1; the input border is
 * a non-text boundary and must meet 3:1 (WCAG 1.4.11). Decorative
 * --border hairlines are exempt and intentionally not asserted.
 */

const css = readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8')

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`)
  expect(start, `missing ${selector} block`).toBeGreaterThanOrEqual(0)
  const block = css.slice(start, css.indexOf('}', start))
  const result: Record<string, string> = {}
  for (const match of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    result[match[1]!] = match[2]!.trim()
  }
  return result
}

const TEXT_PAIRS: Array<[string, string]> = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['primary', 'background'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'card'],
  ['accent-foreground', 'accent'],
  ['destructive', 'background'],
]

describe('contrastRatio', () => {
  it('computes known ratios', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5)
    // White on amber-500 was the failing badge combo (2.15:1);
    // amber-700 is the replacement used across the app.
    expect(contrastRatio('#ffffff', '#f59e0b')).toBeLessThan(3)
    expect(contrastRatio('#ffffff', '#b45309')).toBeGreaterThanOrEqual(4.5)
  })

  it('parses short hex and rejects garbage', () => {
    expect(parseHexColor('#fff')).toEqual([255, 255, 255])
    expect(() => parseHexColor('red')).toThrow()
  })

  it('composites translucent colors over a background', () => {
    expect(compositeOver('rgb(255 255 255 / 1)', '#000000')).toBe('#ffffff')
    expect(compositeOver('rgb(255 255 255 / 0)', '#000000')).toBe('#000000')
  })
})

describe.each([
  ['light', ':root'],
  ['dark', '.dark'],
])('%s theme tokens', (_name, selector) => {
  const theme = tokens(selector)

  it.each(TEXT_PAIRS)('%s on %s meets AA 4.5:1', (fg, bg) => {
    expect(contrastRatio(theme[fg]!, theme[bg]!)).toBeGreaterThanOrEqual(4.5)
  })

  it('input border meets 3:1 against background and card', () => {
    const inputToken = theme.input!
    const input = inputToken.startsWith('#')
      ? inputToken
      : compositeOver(inputToken, theme.background!)
    expect(contrastRatio(input, theme.background!)).toBeGreaterThanOrEqual(3)
    if (inputToken.startsWith('#')) {
      expect(contrastRatio(input, theme.card!)).toBeGreaterThanOrEqual(3)
    }
  })

  it('focus ring meets 3:1 against background', () => {
    expect(contrastRatio(theme.ring!, theme.background!)).toBeGreaterThanOrEqual(3)
  })
})
