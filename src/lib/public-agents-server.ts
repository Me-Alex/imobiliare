import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  isPublicAgentsMissingError,
  normalizePublicAgents,
  type PublicAgent,
} from '@/lib/public-agents'

export interface PublicAgentsResult {
  agents: PublicAgent[]
  /**
   * True when the public-profiles RPC is not reachable yet (migration
   * not applied or Supabase unconfigured). The page then says profiles
   * are not activated instead of claiming no agent opted in.
   */
  unavailable: boolean
}

export async function getPublicAgentsServer(): Promise<PublicAgentsResult> {
  if (!isSupabaseConfigured) return { agents: [], unavailable: true }
  const { data, error } = await supabase.rpc('public_agent_profiles')
  if (error) {
    if (!isPublicAgentsMissingError(error)) {
      console.warn('Public agent profiles unavailable:', error.message)
    }
    return { agents: [], unavailable: true }
  }
  return { agents: normalizePublicAgents(data), unavailable: false }
}

export async function getPublicAgentBySlugServer(
  slug: string,
): Promise<{ agent: PublicAgent | null; unavailable: boolean }> {
  const { agents, unavailable } = await getPublicAgentsServer()
  return { agent: agents.find((agent) => agent.slug === slug) ?? null, unavailable }
}
