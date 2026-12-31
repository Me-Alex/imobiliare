/**
 * Lead routing rules (Phase 63) — pure logic, mirrored by the SQL in
 * supabase/migrations/20261231010000_lead_routing_rules.sql.
 *
 * What existed before: a hardcoded database ordering
 * (private.pick_agent_for_lead: zone match, primary area, stored
 * availability/conversion scores, load ratio, agent id) applied by an
 * insert trigger and an admin "reassign automatically" RPC. No admin
 * configuration, and no record of WHY a lead went to an agent — or why
 * it stayed unassigned (lead_history only got a generic note when the
 * agent actually changed).
 *
 * This module defines the configurable replacement:
 * - an ordered list of rules; the first ENABLED rule whose conditions
 *   (zone / source / score band, null = any) match the lead decides;
 * - each rule picks a strategy (candidate ordering), whether an exact
 *   zone match is required (no 'toate' fallback), and whether the
 *   per-area capacity (max_active_leads) is respected;
 * - every evaluation returns an explicit outcome + reason. A lead is
 *   only ever "assigned" when a winner was actually chosen; disabled
 *   routing, no matching rule, no eligible agent and all-at-capacity
 *   are distinct unassigned reasons, never a silent success.
 *
 * Honesty notes:
 * - availability/conversion scores are STORED values on
 *   agent_service_areas (seeded defaults 100/50), not measurements
 *   computed by this code; strategies that use them say so.
 * - workload is the real count of non-terminal leads per agent at
 *   decision time (database) / in the loaded window (admin UI, with
 *   the bound stated). Nothing here invents agents or counts.
 * - automatic assignment never stamps first_response_at: the SQL
 *   keeps the app.lead_auto_assign flag around its update, exactly as
 *   Phase 5 slice 6 established.
 */

export const LEAD_ROUTING_SETTING_KEY = 'lead_routing_rules'
export const LEAD_ROUTING_MIGRATION_FILE = '20261231010000_lead_routing_rules.sql'
export const LEAD_ROUTING_MAX_RULES = 20
/** Zone value meaning "covers every zone" in agent_service_areas. */
export const LEAD_ROUTING_ALL_ZONES = 'toate'

export const LEAD_ROUTING_STRATEGIES = [
  'zone_first',
  'least_loaded',
  'availability_first',
] as const
export type LeadRoutingStrategy = (typeof LEAD_ROUTING_STRATEGIES)[number]

export const LEAD_ROUTING_STRATEGY_LABELS: Record<LeadRoutingStrategy, string> = {
  zone_first: 'Zonă întâi (ordinea istorică)',
  least_loaded: 'Cel mai puțin încărcat întâi',
  availability_first: 'Scor de disponibilitate stocat întâi',
}

export const LEAD_ROUTING_STRATEGY_DESCRIPTIONS: Record<LeadRoutingStrategy, string> = {
  zone_first:
    'Zonă exactă înaintea acoperirii „toate”, apoi arie principală, scorurile stocate de disponibilitate și conversie, raportul de încărcare și, la egalitate, id-ul agentului.',
  least_loaded:
    'Raportul lead-uri active / capacitate, apoi numărul absolut de lead-uri active, zona exactă, aria principală, scorul stocat de disponibilitate și id-ul agentului.',
  availability_first:
    'Scorul stocat de disponibilitate, apoi scorul stocat de conversie, zona exactă, raportul de încărcare și id-ul agentului. Scorurile sunt valori stocate (implicit 100/50), nu măsurători calculate aici.',
}

export interface LeadRoutingRule {
  /** Stable slug, recorded on every decision this rule makes. */
  id: string
  name: string
  enabled: boolean
  /** Normalized (trimmed, lowercase) zone, or null for any zone. */
  zone: string | null
  /** Normalized lead source, or null for any source. */
  source: string | null
  minScore: number | null
  maxScore: number | null
  strategy: LeadRoutingStrategy
  /** True: only an exact zone area qualifies; 'toate' is not enough. */
  requireZoneMatch: boolean
  /** True: agents at max_active_leads are not eligible. */
  respectCapacity: boolean
}

export interface LeadRoutingConfig {
  version: 1
  /** Global switch. False = no automatic assignment at all. */
  enabled: boolean
  rules: LeadRoutingRule[]
}

/**
 * The pre-Phase-63 behaviour as a config: one catch-all rule with the
 * historical ordering, capacity respected, 'toate' fallback allowed.
 * Seeded by the migration so applying it changes nothing by itself.
 */
export const DEFAULT_LEAD_ROUTING_CONFIG: LeadRoutingConfig = {
  version: 1,
  enabled: true,
  rules: [
    {
      id: 'implicit',
      name: 'Regula implicită (comportamentul istoric)',
      enabled: true,
      zone: null,
      source: null,
      minScore: null,
      maxScore: null,
      strategy: 'zone_first',
      requireZoneMatch: false,
      respectCapacity: true,
    },
  ],
}

export interface LeadRoutingLead {
  /** Desired zone (zone_interest, else property zone/city), any case. */
  zone: string | null
  source: string | null
  score: number | null
}

export interface LeadRoutingCandidate {
  agentId: string
  /** agent_service_areas.zone for this row. */
  zone: string
  isPrimary: boolean
  /** Stored scores (seeded defaults), not computed measurements. */
  availabilityScore: number
  conversionScore: number
  /** Real count of the agent's non-terminal leads. */
  activeLeadCount: number
  maxActiveLeads: number
}

export type LeadRoutingReason =
  | 'assigned'
  | 'routing_disabled'
  | 'invalid_config'
  | 'no_rule_matched'
  | 'zone_unknown'
  | 'zone_match_required'
  | 'no_eligible_agent'
  | 'all_at_capacity'
  | 'assignment_conflict'

export const LEAD_ROUTING_REASON_LABELS: Record<LeadRoutingReason, string> = {
  assigned: 'Repartizat de regula de rutare',
  routing_disabled: 'Rutarea automată este dezactivată',
  invalid_config: 'Configurația de rutare stocată este invalidă',
  no_rule_matched: 'Nicio regulă activă nu se potrivește',
  zone_unknown: 'Zona solicitării este necunoscută, iar regula cere zonă exactă',
  zone_match_required: 'Niciun agent cu zonă exactă (doar acoperire „toate”)',
  no_eligible_agent: 'Niciun agent eligibil pentru zonă',
  all_at_capacity: 'Toți agenții eligibili sunt la capacitate',
  assignment_conflict: 'Actualizarea agentului nu a avut loc',
}

export interface LeadRoutingDecision {
  outcome: 'assigned' | 'unassigned'
  reason: LeadRoutingReason
  /** Set only when outcome is 'assigned'. Never guessed. */
  agentId: string | null
  ruleId: string | null
  ruleName: string | null
  strategy: LeadRoutingStrategy | null
  /** Distinct agents whose area matched before the capacity filter. */
  candidateCount: number
  /** Distinct agents still eligible after the capacity filter. */
  eligibleCount: number
  /** Romanian, n=-bearing explanation for admin/CRM display. */
  explanation: string
}

export function normalizeRoutingValue(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  return normalized ? normalized : null
}

const RULE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/

export type LeadRoutingValidation =
  | { ok: true; config: LeadRoutingConfig }
  | { ok: false; errors: string[] }

function validateScoreBound(value: unknown, label: string, errors: string[]): number | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1000) {
    errors.push(`${label} trebuie să fie un număr între 0 și 1000 sau gol.`)
    return null
  }
  return value
}

/**
 * Strict validation for admin writes (and for reading the stored
 * setting). Unknown fields are dropped; anything structurally wrong
 * is an error, never silently repaired into a different config.
 */
export function validateLeadRoutingConfig(value: unknown): LeadRoutingValidation {
  const errors: string[] = []
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, errors: ['Configurația trebuie să fie un obiect.'] }
  }
  const raw = value as Record<string, unknown>
  if (raw.version !== 1) errors.push('Versiunea configurației trebuie să fie 1.')
  if (typeof raw.enabled !== 'boolean') errors.push('Comutatorul general trebuie să fie activ sau inactiv.')
  if (!Array.isArray(raw.rules)) {
    errors.push('Lista de reguli lipsește.')
    return { ok: false, errors }
  }
  if (raw.rules.length > LEAD_ROUTING_MAX_RULES) {
    errors.push(`Cel mult ${LEAD_ROUTING_MAX_RULES} reguli.`)
  }

  const seenIds = new Set<string>()
  const rules: LeadRoutingRule[] = []
  raw.rules.forEach((entry, index) => {
    const label = `Regula ${index + 1}`
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`${label}: format invalid.`)
      return
    }
    const rule = entry as Record<string, unknown>
    const id = typeof rule.id === 'string' ? rule.id.trim().toLowerCase() : ''
    if (!RULE_ID_PATTERN.test(id)) {
      errors.push(`${label}: id-ul trebuie să fie un slug (litere mici, cifre, cratimă, max 40).`)
    } else if (seenIds.has(id)) {
      errors.push(`${label}: id duplicat „${id}”.`)
    } else {
      seenIds.add(id)
    }
    const name = typeof rule.name === 'string' ? rule.name.trim() : ''
    if (name.length < 1 || name.length > 80) {
      errors.push(`${label}: numele trebuie să aibă între 1 și 80 de caractere.`)
    }
    if (typeof rule.enabled !== 'boolean') errors.push(`${label}: starea activ/inactiv lipsește.`)
    if (typeof rule.requireZoneMatch !== 'boolean') errors.push(`${label}: opțiunea de zonă exactă lipsește.`)
    if (typeof rule.respectCapacity !== 'boolean') errors.push(`${label}: opțiunea de capacitate lipsește.`)
    const strategy = rule.strategy
    if (typeof strategy !== 'string' || !(LEAD_ROUTING_STRATEGIES as readonly string[]).includes(strategy)) {
      errors.push(`${label}: strategie necunoscută.`)
    }
    const zone = rule.zone === null || rule.zone === undefined ? null : normalizeRoutingValue(rule.zone)
    if (rule.zone !== null && rule.zone !== undefined && zone === null) {
      errors.push(`${label}: zona este goală; lasă câmpul gol pentru orice zonă.`)
    }
    if (zone !== null && zone.length > 80) errors.push(`${label}: zona este prea lungă (max 80).`)
    const source = rule.source === null || rule.source === undefined ? null : normalizeRoutingValue(rule.source)
    if (rule.source !== null && rule.source !== undefined && source === null) {
      errors.push(`${label}: sursa este goală; lasă câmpul gol pentru orice sursă.`)
    }
    if (source !== null && source.length > 40) errors.push(`${label}: sursa este prea lungă (max 40).`)
    const minScore = validateScoreBound(rule.minScore, `${label}: scorul minim`, errors)
    const maxScore = validateScoreBound(rule.maxScore, `${label}: scorul maxim`, errors)
    if (minScore !== null && maxScore !== null && minScore > maxScore) {
      errors.push(`${label}: scorul minim este mai mare decât cel maxim.`)
    }
    rules.push({
      id,
      name,
      enabled: rule.enabled === true,
      zone,
      source,
      minScore,
      maxScore,
      strategy: (LEAD_ROUTING_STRATEGIES as readonly string[]).includes(strategy as string)
        ? (strategy as LeadRoutingStrategy)
        : 'zone_first',
      requireZoneMatch: rule.requireZoneMatch === true,
      respectCapacity: rule.respectCapacity === true,
    })
  })

  if (errors.length > 0) return { ok: false, errors }
  return {
    ok: true,
    config: { version: 1, enabled: raw.enabled === true, rules },
  }
}

export interface LeadRoutingSettingState {
  config: LeadRoutingConfig
  /** stored = row present and valid; default = no row yet (historical
   * behaviour); invalid = row present but unreadable (routing must
   * not run on a guessed config). */
  source: 'stored' | 'default' | 'invalid'
  errors: string[]
}

export function leadRoutingConfigFromSetting(
  row: { key: string; value: unknown } | null | undefined,
): LeadRoutingSettingState {
  if (!row || row.key !== LEAD_ROUTING_SETTING_KEY) {
    return { config: DEFAULT_LEAD_ROUTING_CONFIG, source: 'default', errors: [] }
  }
  const validation = validateLeadRoutingConfig(row.value)
  if (!validation.ok) {
    return { config: DEFAULT_LEAD_ROUTING_CONFIG, source: 'invalid', errors: validation.errors }
  }
  return { config: validation.config, source: 'stored', errors: [] }
}

export function leadRoutingRuleMatches(rule: LeadRoutingRule, lead: LeadRoutingLead): boolean {
  if (!rule.enabled) return false
  if (rule.zone !== null && normalizeRoutingValue(lead.zone) !== rule.zone) return false
  if (rule.source !== null && normalizeRoutingValue(lead.source) !== rule.source) return false
  const score = typeof lead.score === 'number' && Number.isFinite(lead.score) ? lead.score : 0
  if (rule.minScore !== null && score < rule.minScore) return false
  if (rule.maxScore !== null && score > rule.maxScore) return false
  return true
}

function zoneRank(candidateZone: string, desiredZone: string | null): number {
  return desiredZone !== null && normalizeRoutingValue(candidateZone) === desiredZone ? 0 : 1
}

function loadRatio(candidate: LeadRoutingCandidate): number {
  return candidate.maxActiveLeads > 0
    ? candidate.activeLeadCount / candidate.maxActiveLeads
    : Number.POSITIVE_INFINITY
}

function compareCandidates(
  strategy: LeadRoutingStrategy,
  desiredZone: string | null,
): (a: LeadRoutingCandidate, b: LeadRoutingCandidate) => number {
  const byId = (a: LeadRoutingCandidate, b: LeadRoutingCandidate) =>
    a.agentId < b.agentId ? -1 : a.agentId > b.agentId ? 1 : 0
  const byZone = (a: LeadRoutingCandidate, b: LeadRoutingCandidate) =>
    zoneRank(a.zone, desiredZone) - zoneRank(b.zone, desiredZone)
  const byPrimary = (a: LeadRoutingCandidate, b: LeadRoutingCandidate) =>
    Number(b.isPrimary) - Number(a.isPrimary)
  const byAvailability = (a: LeadRoutingCandidate, b: LeadRoutingCandidate) =>
    b.availabilityScore - a.availabilityScore
  const byConversion = (a: LeadRoutingCandidate, b: LeadRoutingCandidate) =>
    b.conversionScore - a.conversionScore
  const byLoad = (a: LeadRoutingCandidate, b: LeadRoutingCandidate) =>
    loadRatio(a) - loadRatio(b) || a.activeLeadCount - b.activeLeadCount

  const chains: Record<LeadRoutingStrategy, Array<(a: LeadRoutingCandidate, b: LeadRoutingCandidate) => number>> = {
    zone_first: [byZone, byPrimary, byAvailability, byConversion, byLoad, byId],
    least_loaded: [byLoad, byZone, byPrimary, byAvailability, byId],
    availability_first: [byAvailability, byConversion, byZone, byLoad, byId],
  }
  const chain = chains[strategy]
  return (a, b) => {
    for (const compare of chain) {
      const result = compare(a, b)
      if (result !== 0) return result
    }
    return 0
  }
}

function unassigned(
  reason: LeadRoutingReason,
  rule: LeadRoutingRule | null,
  candidateCount: number,
  eligibleCount: number,
  explanation: string,
): LeadRoutingDecision {
  return {
    outcome: 'unassigned',
    reason,
    agentId: null,
    ruleId: rule?.id ?? null,
    ruleName: rule?.name ?? null,
    strategy: rule?.strategy ?? null,
    candidateCount,
    eligibleCount,
    explanation,
  }
}

/**
 * Evaluate routing for one lead against candidate service-area rows.
 * Pure mirror of private.evaluate_lead_routing in the migration; the
 * database version is authoritative at assignment time and writes the
 * decision row. This version drives admin preview/tests and must not
 * be presented as an assignment that happened.
 */
export function evaluateLeadRouting(
  config: LeadRoutingConfig,
  lead: LeadRoutingLead,
  candidates: readonly LeadRoutingCandidate[],
): LeadRoutingDecision {
  if (!config.enabled) {
    return unassigned(
      'routing_disabled',
      null,
      0,
      0,
      'Rutarea automată este dezactivată de administrator; solicitarea rămâne fără agent până la repartizare manuală.',
    )
  }
  const rule = config.rules.find((entry) => leadRoutingRuleMatches(entry, lead)) ?? null
  if (!rule) {
    return unassigned(
      'no_rule_matched',
      null,
      0,
      0,
      `Nicio regulă activă nu se potrivește (n=${config.rules.filter((entry) => entry.enabled).length} reguli active); solicitarea rămâne fără agent.`,
    )
  }

  const desiredZone = normalizeRoutingValue(lead.zone)
  if (rule.requireZoneMatch && desiredZone === null) {
    return unassigned(
      'zone_unknown',
      rule,
      0,
      0,
      `Regula „${rule.name}” cere zonă exactă, dar zona solicitării este necunoscută; solicitarea rămâne fără agent.`,
    )
  }

  const areaMatches = candidates.filter((candidate) => {
    const areaZone = normalizeRoutingValue(candidate.zone)
    if (rule.requireZoneMatch) return areaZone === desiredZone
    return desiredZone === null || areaZone === desiredZone || areaZone === LEAD_ROUTING_ALL_ZONES
  })
  const candidateCount = new Set(areaMatches.map((candidate) => candidate.agentId)).size
  if (candidateCount === 0) {
    const onlyFallback = rule.requireZoneMatch
      && candidates.some((candidate) => normalizeRoutingValue(candidate.zone) === LEAD_ROUTING_ALL_ZONES)
    return unassigned(
      onlyFallback ? 'zone_match_required' : 'no_eligible_agent',
      rule,
      0,
      0,
      onlyFallback
        ? `Regula „${rule.name}” cere zonă exactă pentru „${desiredZone}”; există doar acoperire „toate”, deci solicitarea rămâne fără agent.`
        : `Regula „${rule.name}”: niciun agent activ nu acoperă zona „${desiredZone ?? 'necunoscută'}” (n=0 candidați); solicitarea rămâne fără agent.`,
    )
  }

  const eligible = rule.respectCapacity
    ? areaMatches.filter((candidate) => candidate.activeLeadCount < candidate.maxActiveLeads)
    : [...areaMatches]
  const eligibleCount = new Set(eligible.map((candidate) => candidate.agentId)).size
  if (eligibleCount === 0) {
    return unassigned(
      'all_at_capacity',
      rule,
      candidateCount,
      0,
      `Regula „${rule.name}”: toți cei n=${candidateCount} agenți eligibili sunt la capacitatea maximă de lead-uri active; solicitarea rămâne fără agent.`,
    )
  }

  const winner = [...eligible].sort(compareCandidates(rule.strategy, desiredZone))[0]
  if (!winner) {
    return unassigned(
      'no_eligible_agent',
      rule,
      candidateCount,
      0,
      `Regula „${rule.name}”: niciun agent eligibil; solicitarea rămâne fără agent.`,
    )
  }
  return {
    outcome: 'assigned',
    reason: 'assigned',
    agentId: winner.agentId,
    ruleId: rule.id,
    ruleName: rule.name,
    strategy: rule.strategy,
    candidateCount,
    eligibleCount,
    explanation:
      `Regula „${rule.name}” (${LEAD_ROUTING_STRATEGY_LABELS[rule.strategy]}): `
      + `n=${eligibleCount} agenți eligibili din n=${candidateCount} candidați; `
      + `agentul ales are ${winner.activeLeadCount}/${winner.maxActiveLeads} lead-uri active `
      + `și acoperă zona „${normalizeRoutingValue(winner.zone) ?? winner.zone}”.`,
  }
}

export interface LeadRoutingDecisionRow {
  id: string
  lead_id: string
  trigger_source: string
  outcome: string
  reason: string
  rule_id: string | null
  rule_name: string | null
  strategy: string | null
  agent_id: string | null
  previous_agent_id: string | null
  candidate_count: number | null
  eligible_count: number | null
  created_at: string
}

export const LEAD_ROUTING_OUTCOME_LABELS: Record<string, string> = {
  assigned: 'Repartizat',
  unchanged: 'Neschimbat (același agent)',
  unassigned: 'Rămas fără agent',
  kept_existing: 'Agent existent păstrat',
  skipped_preset: 'Sărit (agent presetat manual)',
}

export function leadRoutingReasonLabel(reason: string): string {
  return (LEAD_ROUTING_REASON_LABELS as Record<string, string>)[reason]
    ?? (reason === 'already_assigned'
      ? 'Agentul ales era deja responsabil'
      : reason === 'preset_agent'
        ? 'Agent presetat manual la creare; rutarea nu a intervenit'
        : reason)
}

interface PostgrestLikeError {
  code?: string | null
  message?: string | null
}

/**
 * True when the Phase 63 migration has not been applied yet (decision
 * table missing). Callers must then say the rules are not active and
 * refuse to save, never pretend a config was stored or applied.
 */
export function isLeadRoutingSchemaMissingError(
  error: PostgrestLikeError | null | undefined,
): boolean {
  if (!error) return false
  if (error.code === '42P01' || error.code === 'PGRST205') return true
  const message = (error.message ?? '').toLowerCase()
  return message.includes('lead_routing_decisions') && (
    message.includes('does not exist')
    || message.includes('could not find')
    || message.includes('schema cache')
  )
}
