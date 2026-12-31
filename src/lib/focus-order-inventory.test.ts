import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Focus-order inventory (Phase 67). Static approximation — it cannot
 * prove a logical tab order in a real browser, but it pins the
 * mechanical regressions found in the audit:
 * - no positive tabindex (tab order must follow DOM order),
 * - no CSS order/reverse utilities that make visual order diverge
 *   from DOM/tab order,
 * - no `focus:ring-0` (invisible focus),
 * - skip link stays first in the platform shell, before the cookie
 *   banner and header.
 */

const SRC = path.join(process.cwd(), 'src')

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) return tsxFiles(full)
    return entry.endsWith('.tsx') && !entry.endsWith('.test.tsx') ? [full] : []
  })
}

function violations(pattern: RegExp, label: string): string[] {
  const found: string[] = []
  for (const file of tsxFiles(SRC)) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(pattern)) {
      const line = source.slice(0, match.index).split('\n').length
      found.push(`${path.relative(process.cwd(), file)}:${line} ${label}: ${match[0]}`)
    }
  }
  return found
}

describe('focus-order inventory', () => {
  it('no positive tabindex anywhere', () => {
    expect(violations(/tabIndex=\{[1-9]\d*\}|tabIndex="[1-9]\d*"/g, 'positive tabindex')).toEqual([])
  })

  it('no order/reverse utilities diverging visual from DOM order', () => {
    expect(violations(/\border-(?:[1-9]|first|last)\b|flex-(?:col|row)-reverse/g, 'order divergence')).toEqual([])
  })

  it('no invisible-focus utilities', () => {
    expect(violations(/focus:ring-0\b|focus-visible:ring-0\b/g, 'invisible focus')).toEqual([])
  })

  it('skip link precedes cookie banner and header in the shell', () => {
    const source = readFileSync(path.join(SRC, 'components/platform-app.tsx'), 'utf8')
    const skip = source.indexOf('skip-link')
    const cookie = source.indexOf('<CookieConsent />')
    const header = source.indexOf('<SiteHeader')
    expect(skip).toBeGreaterThan(-1)
    expect(cookie).toBeGreaterThan(skip)
    expect(header).toBeGreaterThan(cookie)
    expect(source).toContain('<KeyboardShortcutsHelp />')
  })

  it('back-to-top and footer return focus to main instead of dropping it', () => {
    for (const file of [
      'src/components/layout/back-to-top.tsx',
      'src/components/layout/site-footer.tsx',
    ]) {
      expect(readFileSync(path.join(process.cwd(), file), 'utf8'))
        .toContain("getElementById('main-content')?.focus")
    }
  })
})
