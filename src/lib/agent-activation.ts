/**
 * Agent activation report (Phase 80, preparation).
 *
 * Inventoried existing pieces, unchanged:
 * - Public profiles (Phase 10): opt-in only (`public_profile` default
 *   false, migration queue #10), active AGENT/ADMIN only, slug
 *   required; bio/company/license are profile fields the agent
 *   maintains. Nobody becomes public by applying the migration.
 * - Availability (Phases 7/35): agent-declared weekly windows
 *   (`agent_availability_windows`, queue #8) generate viewing slots;
 *   no windows = no slots, honest "request a time" fallback.
 * - Lead SLA (Phase 5): first-response target setting (queue #5);
 *   lead routing (Phase 63) chooses from `agent_service_areas`.
 *
 * This report answers "who is actually activated?" from real rows
 * only: it invents no agents, no availability, and no opt-ins.
 * Pre-migration states are `unknown` (schema absent), never counted
 * as done or missing. An empty agent list is an honest empty state.
 * Counts derive from the admin dashboard's bounded windows and must
 * be labelled as such in the UI.
 */

export type ActivationItemState = 'done' | 'missing' | 'unknown'

export interface ActivationItem {
  id: 'active-account' | 'public-profile' | 'profile-details' | 'availability' | 'service-areas'
  label: string
  state: ActivationItemState
  detail: string
}

export interface AgentActivationInput {
  id: string
  name: string
  role: 'AGENT' | 'ADMIN'
  isActive: boolean
  /** null = public-profile schema not applied yet (unknown, not "no"). */
  publicProfile: boolean | null
  publicSlug: string | null
  bio: string | null
  companyName: string | null
  licenseNumber: string | null
  /** null = availability schema not applied yet. */
  availabilityWindows: number | null
  serviceAreas: number
  /** Bounded-window counts from the dashboard payload. */
  assignedListings: number
  openLeads: number
}

export interface AgentActivation {
  id: string
  name: string
  role: 'AGENT' | 'ADMIN'
  verdict: 'activated' | 'partial' | 'not-started' | 'inactive'
  items: ActivationItem[]
  assignedListings: number
  openLeads: number
}

export interface AgentActivationReport {
  agents: AgentActivation[]
  summary: {
    total: number
    activated: number
    partial: number
    notStarted: number
    inactive: number
    optedIn: number
    withAvailability: number
  }
  /** Platform-level gates, stated once instead of per agent. */
  platform: {
    publicProfileSchemaAvailable: boolean
    availabilitySchemaAvailable: boolean
    leadSlaSchemaAvailable: boolean
    leadResponseTargetMinutes: number
  }
}

function assessAgent(input: AgentActivationInput): AgentActivation {
  const items: ActivationItem[] = []

  items.push({
    id: 'active-account',
    label: 'Cont activ',
    state: input.isActive ? 'done' : 'missing',
    detail: input.isActive ? 'Contul este activ.' : 'Contul este dezactivat; nu poate fi public sau rutat.',
  })

  if (input.publicProfile === null) {
    items.push({
      id: 'public-profile',
      label: 'Profil public (opt-in)',
      state: 'unknown',
      detail: 'Schema profilurilor publice nu e aplicată (migrarea #10); starea opt-in e necunoscută, nu „nu”.',
    })
  } else if (input.publicProfile && input.publicSlug) {
    items.push({
      id: 'public-profile',
      label: 'Profil public (opt-in)',
      state: 'done',
      detail: `Opt-in activ, pagină publică /agenti/${input.publicSlug}.`,
    })
  } else if (input.publicProfile) {
    items.push({
      id: 'public-profile',
      label: 'Profil public (opt-in)',
      state: 'missing',
      detail: 'Opt-in fără slug public: pagina publică nu poate exista până la setarea slug-ului.',
    })
  } else {
    items.push({
      id: 'public-profile',
      label: 'Profil public (opt-in)',
      state: 'missing',
      detail: 'Nu a optat pentru profil public (implicit oprit; decizia agentului).',
    })
  }

  const details = [
    input.bio?.trim() ? null : 'bio',
    input.companyName?.trim() ? null : 'companie',
    input.licenseNumber?.trim() ? null : 'licență',
  ].filter(Boolean) as string[]
  items.push({
    id: 'profile-details',
    label: 'Detalii profil (bio/companie/licență)',
    state: details.length === 0 ? 'done' : 'missing',
    detail: details.length === 0
      ? 'Bio, companie și licență completate.'
      : `Lipsește: ${details.join(', ')}.`,
  })

  if (input.availabilityWindows === null) {
    items.push({
      id: 'availability',
      label: 'Disponibilitate vizionări',
      state: 'unknown',
      detail: 'Schema disponibilității nu e aplicată (migrarea #8); ferestrele sunt necunoscute.',
    })
  } else {
    items.push({
      id: 'availability',
      label: 'Disponibilitate vizionări',
      state: input.availabilityWindows > 0 ? 'done' : 'missing',
      detail: input.availabilityWindows > 0
        ? `${input.availabilityWindows} ferestre săptămânale declarate; sloturile se generează doar din ele.`
        : 'Nicio fereastră declarată: nu se generează sloturi, rămâne cererea manuală de oră.',
    })
  }

  items.push({
    id: 'service-areas',
    label: 'Arii de serviciu (rutare lead-uri)',
    state: input.serviceAreas > 0 ? 'done' : 'missing',
    detail: input.serviceAreas > 0
      ? `${input.serviceAreas} arii declarate pentru rutare.`
      : 'Nicio arie declarată: rutarea nu îl poate alege pe criteriul de zonă.',
  })

  const done = items.filter((item) => item.state === 'done').length
  const verdict: AgentActivation['verdict'] = !input.isActive
    ? 'inactive'
    : done === items.length
      ? 'activated'
      : done <= 1
        ? 'not-started'
        : 'partial'

  return {
    id: input.id,
    name: input.name,
    role: input.role,
    verdict,
    items,
    assignedListings: input.assignedListings,
    openLeads: input.openLeads,
  }
}

export function buildAgentActivationReport(
  inputs: readonly AgentActivationInput[],
  platform: AgentActivationReport['platform'],
): AgentActivationReport {
  const agents = inputs.map(assessAgent)
  return {
    agents,
    summary: {
      total: agents.length,
      activated: agents.filter((a) => a.verdict === 'activated').length,
      partial: agents.filter((a) => a.verdict === 'partial').length,
      notStarted: agents.filter((a) => a.verdict === 'not-started').length,
      inactive: agents.filter((a) => a.verdict === 'inactive').length,
      optedIn: inputs.filter((a) => a.publicProfile === true && Boolean(a.publicSlug)).length,
      withAvailability: inputs.filter((a) => (a.availabilityWindows ?? 0) > 0).length,
    },
    platform,
  }
}

/** True when an error means the probed schema is not applied yet. */
export function isActivationSchemaMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : ''
  const message = 'message' in error ? String((error as { message?: unknown }).message ?? '') : ''
  return code === 'PGRST204' || code === '42703' || code === '42P01' || code === 'PGRST205'
    || /public_profile|public_slug|agent_availability_windows/.test(message)
}
