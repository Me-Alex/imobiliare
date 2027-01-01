import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MIGRATION_QUEUE } from './migration-queue'
import {
  classifyProbeError,
  MIGRATION_PROBES,
  probeMigrationStatus,
  summarizeMigrationStatus,
  type MigrationProbeClient,
  type MigrationStatusItem,
} from './migration-status'

describe('migration probe manifest (Phase 103)', () => {
  it('pins one probe decision per queued migration, in order', () => {
    expect(MIGRATION_PROBES.map((probe) => probe.file)).toEqual(
      MIGRATION_QUEUE.map((queued) => queued.file),
    )
  })
})

describe('probe classification (Phase 103)', () => {
  it('applied only on a clean answer', () => {
    expect(classifyProbeError(null).state).toBe('applied')
  })

  it('missing only on does-not-exist evidence', () => {
    expect(classifyProbeError({ code: 'PGRST204' }).state).toBe('missing')
    expect(classifyProbeError({ code: '42P01' }).state).toBe('missing')
    expect(
      classifyProbeError({ message: 'column properties.x does not exist' }).state,
    ).toBe('missing')
  })

  it('permission, RLS and network failures are honest unknown', () => {
    expect(classifyProbeError({ code: '42501' }).state).toBe('unknown')
    expect(classifyProbeError({ message: 'fetch failed' }).state).toBe('unknown')
    expect(classifyProbeError({ code: 'XX000', message: 'boom' }).state).toBe('unknown')
  })
})

const item = (
  position: number,
  state: MigrationStatusItem['state'],
): MigrationStatusItem => ({
  position,
  file: `m${position}.sql`,
  summary: '',
  probe: '',
  state,
  detail: null,
})

describe('migration status summary (Phase 103)', () => {
  it('names the first missing and flags out-of-order applied', () => {
    const report = summarizeMigrationStatus([
      item(1, 'applied'),
      item(2, 'missing'),
      item(3, 'applied'),
      item(4, 'unknown'),
    ])
    expect(report.firstMissing).toBe('m2.sql')
    expect(report.appliedAfterMissing).toEqual(['m3.sql'])
    expect(report.counts).toEqual({ applied: 2, missing: 1, unknown: 1 })
    expect(report.verdict).toContain('nu a fost aplicată strict în ordine')
  })

  it('unknown-only never reads as applied', () => {
    const report = summarizeMigrationStatus([item(1, 'applied'), item(2, 'unknown')])
    expect(report.firstMissing).toBeNull()
    expect(report.verdict).toContain('necunoscută')
  })
})

describe('probe executor (Phase 103)', () => {
  it('null client yields all-unknown, never a guess', async () => {
    const report = await probeMigrationStatus(null)
    expect(report.counts.unknown).toBe(MIGRATION_QUEUE.length)
    expect(report.counts.applied).toBe(0)
  })

  it('runs read-only probes and keeps none-kind unknown', async () => {
    const client: MigrationProbeClient = {
      from: () => ({
        select: () => ({
          limit: async () => ({ error: { code: 'PGRST205' } }),
        }),
      }),
      rpc: async () => ({ error: null }),
    }
    const report = await probeMigrationStatus(client)
    const noneCount = MIGRATION_PROBES.filter((probe) => probe.kind === 'none').length
    const rpcCount = MIGRATION_PROBES.filter((probe) => probe.kind === 'rpc').length
    expect(report.counts.unknown).toBe(noneCount)
    expect(report.counts.applied).toBe(rpcCount)
    expect(report.counts.missing).toBe(MIGRATION_QUEUE.length - noneCount - rpcCount)
  })

  it('guard: wired into the admin dashboard only', () => {
    const dashboard = readFileSync(
      path.join(process.cwd(), 'src/app/api/admin/dashboard/route.ts'),
      'utf8',
    )
    expect(dashboard).toContain('probeMigrationStatus')
    const health = readFileSync(
      path.join(process.cwd(), 'src/app/api/health/route.ts'),
      'utf8',
    )
    expect(health).not.toContain('migration')
  })
})
