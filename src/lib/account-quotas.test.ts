import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  QUOTAS,
  quotaExceededMessage,
  quotaFor,
  quotaOptions,
} from './account-quotas'
import { moderationSignals, type SignalReportRow } from './moderation-signals'

const root = path.join(__dirname, '..', '..')
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8')

function routeFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...routeFiles(full))
    else if (entry === 'route.ts') out.push(path.relative(root, full))
  }
  return out
}

/** Evaluate a windowMs literal like `60 * 60_000` (digits/underscore/* only). */
function evalWindow(expr: string): number {
  if (!/^[0-9_ *]+$/.test(expr)) throw new Error(`unsafe window expr: ${expr}`)
  return expr
    .split('*')
    .map((part) => Number(part.trim().replace(/_/g, '')))
    .reduce((a, b) => a * b, 1)
}

describe('quota registry vs route files (Phase 97)', () => {
  it('every checkGlobalRateLimit call site is registered with exact values', () => {
    const found: string[] = []
    for (const file of routeFiles(path.join(root, 'src/app/api'))) {
      const src = read(file)
      for (const match of src.matchAll(/checkGlobalRateLimit\(request, \{([\s\S]*?)\}\)/g)) {
        const body = match[1] ?? ''
        const route = /route: '([^']+)'/.exec(body)?.[1] ?? ''
        expect(route, file).toBeTruthy()
        found.push(route)
        const quota = quotaFor(route)
        expect(quota.file, route).toBe(file)
        expect(Number(/max: (\d+)/.exec(body)?.[1] ?? '0'), route).toBe(quota.max)
        expect(evalWindow(/windowMs: ([0-9_ *]+)/.exec(body)?.[1] ?? '0'), route).toBe(quota.windowMs)
        expect(/onStoreFailure: '(\w+)'/.exec(body)?.[1], route).toBe(quota.onStoreFailure)
        expect(body.includes('identity:'), route).toBe(quota.identity === 'account')
      }
      // Registry-helper call sites: quotaOptions('route', ...)
      for (const match of src.matchAll(/quotaOptions\('([^']+)'/g)) {
        const route = match[1] ?? ''
        found.push(route)
        expect(quotaFor(route).file, route).toBe(file)
      }
    }
    expect(found.sort()).toEqual(QUOTAS.map((q) => q.route).sort())
  })

  it('per-account quotas cover reveal, messages, offers, reports, reviews', () => {
    for (const route of [
      'contact-reveal',
      'deal-message-notify',
      'deal-offer-notify',
      'listing-report',
      'listing-report-appeal',
      'agent-review-create',
    ]) {
      expect(quotaFor(route).identity, route).toBe('account')
    }
    expect(quotaOptions('contact-reveal', 'user-1')).toMatchObject({
      route: 'contact-reveal', max: 20, identity: 'user-1',
    })
    expect(quotaOptions('contact', 'user-1')).not.toHaveProperty('identity')
  })

  it('429 copy states the real limit, window and scope', () => {
    expect(quotaExceededMessage('contact-reveal')).toContain('20 afișări de contact pe cont')
    expect(quotaExceededMessage('listing-report')).toContain('10 raportări de anunțuri pe cont')
    expect(quotaExceededMessage('newsletter')).toContain('3 abonări newsletter de pe această conexiune')
    expect(quotaExceededMessage('agent-review-create')).toContain('într-o oră')
  })
})

describe('moderation signals', () => {
  const rows: SignalReportRow[] = [
    { id: '1', property_id: 'p1', reporter_id: 'u1', category: 'duplicat', status: 'OPEN' },
    { id: '2', property_id: 'p1', reporter_id: 'u2', category: 'duplicat', status: 'OPEN' },
    { id: '3', property_id: 'p2', reporter_id: 'u1', category: 'altul', status: 'DISMISSED' },
    { id: '4', property_id: 'p3', reporter_id: 'u3', category: 'altul', status: 'OPEN' },
  ]
  it('counts repeats with basis, no verdict', () => {
    const signals = moderationSignals(rows[0] as SignalReportRow, rows)
    expect(signals.reportsForProperty).toBe(2)
    expect(signals.openReportsForProperty).toBe(2)
    expect(signals.duplicateReportsForProperty).toBe(2)
    expect(signals.reportsByReporter).toBe(2)
    expect(signals.lines.join(' ')).toContain('coada încărcată')
    expect(signals.lines.join(' ')).not.toMatch(/spam|fraud|fake/i)
  })
  it('single report produces no signal lines', () => {
    expect(moderationSignals(rows[3] as SignalReportRow, rows).lines).toEqual([])
  })
  it('admin route + panel surface signals as manual context', () => {
    expect(read('src/app/api/admin/listing-reports/route.ts')).toContain('moderationSignals(report, reports)')
    expect(read('src/components/admin/listing-moderation-panel.tsx')).toContain('nu un verdict automat')
  })
})
