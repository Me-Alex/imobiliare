import { describe, expect, it } from 'vitest'
import {
  buildAgentActivationReport,
  isActivationSchemaMissingError,
  type AgentActivationInput,
} from './agent-activation'

const PLATFORM = {
  publicProfileSchemaAvailable: true,
  availabilitySchemaAvailable: true,
  leadSlaSchemaAvailable: true,
  leadResponseTargetMinutes: 30,
}

const ACTIVATED: AgentActivationInput = {
  id: 'a1',
  name: 'Agent Real',
  role: 'AGENT',
  isActive: true,
  publicProfile: true,
  publicSlug: 'agent-real-a1',
  bio: 'Bio',
  companyName: 'HQS',
  licenseNumber: 'LIC-1',
  availabilityWindows: 5,
  serviceAreas: 2,
  assignedListings: 3,
  openLeads: 1,
}

describe('buildAgentActivationReport (Phase 80)', () => {
  it('empty input is an honest empty report, no invented agents', () => {
    const report = buildAgentActivationReport([], PLATFORM)
    expect(report.agents).toEqual([])
    expect(report.summary.total).toBe(0)
    expect(report.summary.optedIn).toBe(0)
  })

  it('a fully set-up agent is activated with every item done', () => {
    const report = buildAgentActivationReport([ACTIVATED], PLATFORM)
    expect(report.agents[0]?.verdict).toBe('activated')
    expect(report.agents[0]?.items.every((item) => item.state === 'done')).toBe(true)
    expect(report.summary).toMatchObject({ activated: 1, optedIn: 1, withAvailability: 1 })
  })

  it('opted-out, no availability, no areas reads as not-started with reasons', () => {
    const report = buildAgentActivationReport([{
      ...ACTIVATED,
      publicProfile: false,
      publicSlug: null,
      bio: null,
      companyName: null,
      licenseNumber: null,
      availabilityWindows: 0,
      serviceAreas: 0,
    }], PLATFORM)
    const agent = report.agents[0]
    expect(agent?.verdict).toBe('not-started')
    const byId = Object.fromEntries(agent!.items.map((item) => [item.id, item]))
    expect(byId['public-profile']?.detail).toContain('decizia agentului')
    expect(byId.availability?.detail).toContain('nu se generează sloturi')
    expect(report.summary.optedIn).toBe(0)
  })

  it('pre-migration nulls are unknown, never done or missing', () => {
    const report = buildAgentActivationReport([{
      ...ACTIVATED,
      publicProfile: null,
      publicSlug: null,
      availabilityWindows: null,
    }], { ...PLATFORM, publicProfileSchemaAvailable: false, availabilitySchemaAvailable: false })
    const byId = Object.fromEntries(report.agents[0]!.items.map((item) => [item.id, item]))
    expect(byId['public-profile']?.state).toBe('unknown')
    expect(byId.availability?.state).toBe('unknown')
    expect(report.agents[0]?.verdict).toBe('partial')
    expect(report.summary.optedIn).toBe(0)
    expect(report.summary.withAvailability).toBe(0)
  })

  it('inactive accounts are inactive regardless of setup; opt-in without slug is missing', () => {
    const report = buildAgentActivationReport([
      { ...ACTIVATED, id: 'a2', isActive: false },
      { ...ACTIVATED, id: 'a3', publicSlug: null },
    ], PLATFORM)
    expect(report.agents[0]?.verdict).toBe('inactive')
    const slugItem = report.agents[1]?.items.find((item) => item.id === 'public-profile')
    expect(slugItem?.state).toBe('missing')
    expect(report.summary.inactive).toBe(1)
  })
})

describe('isActivationSchemaMissingError (Phase 80)', () => {
  it('recognises missing column/table errors only', () => {
    expect(isActivationSchemaMissingError({ code: '42703', message: 'column public_profile' })).toBe(true)
    expect(isActivationSchemaMissingError({ code: '42P01', message: 'relation missing' })).toBe(true)
    expect(isActivationSchemaMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isActivationSchemaMissingError(null)).toBe(false)
  })
})
