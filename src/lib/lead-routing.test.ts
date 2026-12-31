import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LEAD_ROUTING_CONFIG,
  evaluateLeadRouting,
  isLeadRoutingSchemaMissingError,
  leadRoutingConfigFromSetting,
  validateLeadRoutingConfig,
  type LeadRoutingCandidate,
  type LeadRoutingConfig,
  type LeadRoutingRule,
} from './lead-routing'

function rule(overrides: Partial<LeadRoutingRule> = {}): LeadRoutingRule {
  return {
    id: 'regula',
    name: 'Regulă de test',
    enabled: true,
    zone: null,
    source: null,
    minScore: null,
    maxScore: null,
    strategy: 'zone_first',
    requireZoneMatch: false,
    respectCapacity: true,
    ...overrides,
  }
}

function config(rules: LeadRoutingRule[], enabled = true): LeadRoutingConfig {
  return { version: 1, enabled, rules }
}

function candidate(overrides: Partial<LeadRoutingCandidate> = {}): LeadRoutingCandidate {
  return {
    agentId: 'agent-a',
    zone: 'toate',
    isPrimary: true,
    availabilityScore: 100,
    conversionScore: 50,
    activeLeadCount: 0,
    maxActiveLeads: 30,
    ...overrides,
  }
}

const lead = { zone: 'Pipera', source: 'website', score: 40 }

describe('evaluateLeadRouting — rule matching', () => {
  it('first matching enabled rule wins; disabled and non-matching rules are skipped', () => {
    const decision = evaluateLeadRouting(
      config([
        rule({ id: 'dezactivata', enabled: false, strategy: 'least_loaded' }),
        rule({ id: 'alta-zona', zone: 'otopeni', strategy: 'least_loaded' }),
        rule({ id: 'pipera', zone: 'pipera', strategy: 'availability_first' }),
        rule({ id: 'generala' }),
      ]),
      lead,
      [candidate()],
    )
    expect(decision.outcome).toBe('assigned')
    expect(decision.ruleId).toBe('pipera')
    expect(decision.strategy).toBe('availability_first')
  })

  it('matches source and score band, bounds inclusive', () => {
    const cfg = config([
      rule({ id: 'cald', source: 'portal', minScore: 80 }),
      rule({ id: 'mediu', minScore: 40, maxScore: 79 }),
    ])
    expect(evaluateLeadRouting(cfg, { zone: null, source: 'portal', score: 80 }, [candidate()]).ruleId).toBe('cald')
    expect(evaluateLeadRouting(cfg, { zone: null, source: 'website', score: 40 }, [candidate()]).ruleId).toBe('mediu')
    const none = evaluateLeadRouting(cfg, { zone: null, source: 'website', score: 10 }, [candidate()])
    expect(none).toMatchObject({ outcome: 'unassigned', reason: 'no_rule_matched', agentId: null })
  })

  it('global switch off is an explicit unassigned state, never an assignment', () => {
    const decision = evaluateLeadRouting(config([rule()], false), lead, [candidate()])
    expect(decision).toMatchObject({ outcome: 'unassigned', reason: 'routing_disabled', agentId: null })
    expect(decision.explanation).toContain('dezactivată')
  })

  it('no rules at all means no_rule_matched', () => {
    expect(evaluateLeadRouting(config([]), lead, [candidate()]).reason).toBe('no_rule_matched')
  })
})

describe('evaluateLeadRouting — eligibility and honesty', () => {
  it('no candidate covering the zone → no_eligible_agent with n=0', () => {
    const decision = evaluateLeadRouting(
      config([rule()]),
      lead,
      [candidate({ zone: 'otopeni' })],
    )
    expect(decision).toMatchObject({
      outcome: 'unassigned', reason: 'no_eligible_agent', agentId: null,
      candidateCount: 0, eligibleCount: 0,
    })
    expect(decision.explanation).toContain('n=0')
  })

  it('requireZoneMatch rejects the toate fallback with its own reason', () => {
    const decision = evaluateLeadRouting(
      config([rule({ requireZoneMatch: true })]),
      lead,
      [candidate({ zone: 'toate' })],
    )
    expect(decision).toMatchObject({ outcome: 'unassigned', reason: 'zone_match_required', agentId: null })
  })

  it('requireZoneMatch with unknown lead zone → zone_unknown', () => {
    const decision = evaluateLeadRouting(
      config([rule({ requireZoneMatch: true })]),
      { zone: null, source: null, score: null },
      [candidate({ zone: 'pipera' })],
    )
    expect(decision).toMatchObject({ outcome: 'unassigned', reason: 'zone_unknown', agentId: null })
  })

  it('all candidates at capacity → all_at_capacity, counts stated', () => {
    const decision = evaluateLeadRouting(
      config([rule()]),
      lead,
      [
        candidate({ agentId: 'a', activeLeadCount: 30, maxActiveLeads: 30 }),
        candidate({ agentId: 'b', zone: 'pipera', activeLeadCount: 5, maxActiveLeads: 5 }),
      ],
    )
    expect(decision).toMatchObject({
      outcome: 'unassigned', reason: 'all_at_capacity', agentId: null,
      candidateCount: 2, eligibleCount: 0,
    })
    expect(decision.explanation).toContain('n=2')
  })

  it('respectCapacity=false may pick an agent at capacity, and says the load', () => {
    const decision = evaluateLeadRouting(
      config([rule({ respectCapacity: false })]),
      lead,
      [candidate({ activeLeadCount: 30, maxActiveLeads: 30 })],
    )
    expect(decision.outcome).toBe('assigned')
    expect(decision.explanation).toContain('30/30')
  })

  it('unknown lead zone without requireZoneMatch matches any area (historical behaviour)', () => {
    const decision = evaluateLeadRouting(
      config([rule()]),
      { zone: null, source: null, score: null },
      [candidate({ zone: 'otopeni' })],
    )
    expect(decision.outcome).toBe('assigned')
  })
})

describe('evaluateLeadRouting — strategies and tie-breaks', () => {
  const exact = candidate({ agentId: 'exact', zone: 'pipera', availabilityScore: 10, activeLeadCount: 20 })
  const fallback = candidate({ agentId: 'fallback', zone: 'toate', availabilityScore: 100, activeLeadCount: 0 })

  it('zone_first prefers the exact zone over availability and load (historical order)', () => {
    const decision = evaluateLeadRouting(config([rule({ strategy: 'zone_first' })]), lead, [fallback, exact])
    expect(decision.agentId).toBe('exact')
    expect(decision).toMatchObject({ candidateCount: 2, eligibleCount: 2 })
  })

  it('least_loaded prefers the lower load ratio even without exact zone', () => {
    const decision = evaluateLeadRouting(config([rule({ strategy: 'least_loaded' })]), lead, [exact, fallback])
    expect(decision.agentId).toBe('fallback')
  })

  it('availability_first prefers the stored availability score', () => {
    const decision = evaluateLeadRouting(config([rule({ strategy: 'availability_first' })]), lead, [exact, fallback])
    expect(decision.agentId).toBe('fallback')
  })

  it('full tie breaks deterministically on agent id, regardless of input order', () => {
    const a = candidate({ agentId: 'agent-a' })
    const b = candidate({ agentId: 'agent-b' })
    expect(evaluateLeadRouting(config([rule()]), lead, [b, a]).agentId).toBe('agent-a')
    expect(evaluateLeadRouting(config([rule()]), lead, [a, b]).agentId).toBe('agent-a')
  })

  it('zone_first tie-breaks: primary, availability, conversion, then load ratio', () => {
    const primary = candidate({ agentId: 'p', zone: 'pipera', isPrimary: true, availabilityScore: 1 })
    const secondary = candidate({ agentId: 's', zone: 'pipera', isPrimary: false, availabilityScore: 100 })
    expect(evaluateLeadRouting(config([rule()]), lead, [secondary, primary]).agentId).toBe('p')

    const converted = candidate({ agentId: 'c', zone: 'pipera', conversionScore: 90, activeLeadCount: 29 })
    const idle = candidate({ agentId: 'i', zone: 'pipera', conversionScore: 10, activeLeadCount: 0 })
    expect(evaluateLeadRouting(config([rule()]), lead, [idle, converted]).agentId).toBe('c')
  })

  it('counts distinct agents, not service-area rows', () => {
    const decision = evaluateLeadRouting(config([rule()]), lead, [
      candidate({ agentId: 'a', zone: 'pipera' }),
      candidate({ agentId: 'a', zone: 'toate' }),
      candidate({ agentId: 'b', zone: 'toate' }),
    ])
    expect(decision).toMatchObject({ candidateCount: 2, eligibleCount: 2 })
  })

  it('default config reproduces the historical catch-all', () => {
    const decision = evaluateLeadRouting(DEFAULT_LEAD_ROUTING_CONFIG, lead, [fallback, exact])
    expect(decision).toMatchObject({ outcome: 'assigned', agentId: 'exact', ruleId: 'implicit' })
  })
})

describe('validateLeadRoutingConfig / setting state', () => {
  it('accepts and normalizes a valid config', () => {
    const result = validateLeadRoutingConfig({
      version: 1,
      enabled: true,
      rules: [{
        id: 'Pipera-1', name: ' Pipera ', enabled: true, zone: ' Pipera ',
        source: null, minScore: null, maxScore: null, strategy: 'least_loaded',
        requireZoneMatch: true, respectCapacity: false, extra: 'dropped',
      }],
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.config.rules[0]).toMatchObject({ id: 'pipera-1', name: 'Pipera', zone: 'pipera' })
      expect(result.config.rules[0]).not.toHaveProperty('extra')
    }
  })

  it('rejects duplicate ids, unknown strategies and inverted score bands', () => {
    const base = {
      id: 'x', name: 'X', enabled: true, zone: null, source: null,
      minScore: 90, maxScore: 10, strategy: 'random',
      requireZoneMatch: false, respectCapacity: true,
    }
    const result = validateLeadRoutingConfig({ version: 1, enabled: true, rules: [base, base] })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.length).toBeGreaterThanOrEqual(3)
  })

  it('missing row is default, unreadable row is invalid (never guessed)', () => {
    expect(leadRoutingConfigFromSetting(null).source).toBe('default')
    expect(leadRoutingConfigFromSetting({ key: 'other', value: {} }).source).toBe('default')
    const invalid = leadRoutingConfigFromSetting({ key: 'lead_routing_rules', value: { version: 2 } })
    expect(invalid.source).toBe('invalid')
    expect(invalid.errors.length).toBeGreaterThan(0)
    const stored = leadRoutingConfigFromSetting({
      key: 'lead_routing_rules',
      value: DEFAULT_LEAD_ROUTING_CONFIG,
    })
    expect(stored.source).toBe('stored')
  })

  it('schema-missing detection only for the routing table', () => {
    expect(isLeadRoutingSchemaMissingError({ code: '42P01', message: 'relation "public.lead_routing_decisions" does not exist' })).toBe(true)
    expect(isLeadRoutingSchemaMissingError({ message: 'Could not find the table public.lead_routing_decisions in the schema cache' })).toBe(true)
    expect(isLeadRoutingSchemaMissingError({ code: '42501', message: 'permission denied for table lead_routing_decisions' })).toBe(false)
    expect(isLeadRoutingSchemaMissingError(null)).toBe(false)
  })
})
