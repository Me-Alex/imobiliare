import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Icon-button accessible-name inventory (Phase 7).
 *
 * A button/link whose only child is a single icon component, and any
 * `size="icon"` Button, must carry an aria-label (or title/sr-only
 * text). This is a static approximation: buttons with expression
 * children (`{label}`, ternaries) are assumed to render text and are
 * not flagged, so the test stays stable instead of brittle.
 */

const SRC = path.join(process.cwd(), 'src')

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) return tsxFiles(full)
    return entry.endsWith('.tsx') && !entry.endsWith('.test.tsx') ? [full] : []
  })
}

/** Index just past the `>` closing the tag that starts at `start`. */
function tagEnd(source: string, start: number): number {
  let depth = 0
  let quote: string | null = null
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i]
    if (quote) {
      if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
    } else if (ch === '{') {
      depth += 1
    } else if (ch === '}') {
      depth -= 1
    } else if (ch === '>' && depth === 0 && source[i - 1] !== '=') {
      return i + 1
    }
  }
  return source.length
}

function violations(): string[] {
  const found: string[] = []
  for (const file of tsxFiles(SRC)) {
    const source = readFileSync(file, 'utf8')
    const rel = path.relative(process.cwd(), file)
    for (const match of source.matchAll(/<(Button|button|a)(?=[\s>])/g)) {
      const start = match.index
      const end = tagEnd(source, start)
      const opening = source.slice(start, end)
      if (opening.endsWith('/>')) continue
      const labelled = /aria-label|aria-labelledby|title=/.test(opening)
      const line = source.slice(0, start).split('\n').length
      if (opening.includes('size="icon"') && !labelled) {
        found.push(`${rel}:${line} size="icon" Button without aria-label`)
        continue
      }
      const close = source.indexOf(`</${match[1]}>`, end)
      if (close === -1) continue
      const children = source
        .slice(end, close)
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
        .trim()
      const iconOnly = /^<[A-Z][\w.]*\b[^>]*\/>$/.test(children)
      if (iconOnly && !labelled && !children.includes('sr-only')) {
        found.push(`${rel}:${line} icon-only <${match[1]}> without aria-label`)
      }
    }
  }
  return found
}

describe('icon-button inventory', () => {
  it('every icon-only button/link has an accessible name', () => {
    expect(violations()).toEqual([])
  })

  it('framer-motion is not imported anywhere', () => {
    const offenders = tsxFiles(SRC).filter((file) =>
      readFileSync(file, 'utf8').includes("from 'framer-motion'"),
    )
    expect(offenders).toEqual([])
  })
})
