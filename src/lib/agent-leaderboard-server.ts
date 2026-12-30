import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  isLeaderboardMissingError,
  normalizeLeaderboardAgents,
  type LeaderboardAgent,
} from '@/lib/agent-leaderboard'

export interface LeaderboardResult {
  agents: LeaderboardAgent[]
  /**
   * True when the leaderboard RPC is not reachable yet (migration not
   * applied or Supabase unconfigured). The page then says the
   * leaderboard is not activated instead of claiming no agent
   * qualifies — and shows no ranking at all.
   */
  unavailable: boolean
}

export async function getAgentLeaderboardServer(): Promise<LeaderboardResult> {
  if (!isSupabaseConfigured) return { agents: [], unavailable: true }
  const { data, error } = await supabase.rpc('public_agent_leaderboard')
  if (error) {
    if (!isLeaderboardMissingError(error)) {
      console.warn('Agent leaderboard unavailable:', error.message)
    }
    return { agents: [], unavailable: true }
  }
  return { agents: normalizeLeaderboardAgents(data), unavailable: false }
}
