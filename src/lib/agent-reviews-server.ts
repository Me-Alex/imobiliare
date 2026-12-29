import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  isAgentReviewsMissingError,
  normalizePublicReviews,
  summarizeReviews,
  type AgentReviewSummary,
  type AgentReviewSummaryRow,
  type PublicAgentReview,
} from '@/lib/agent-reviews'

export interface PublicAgentReviewsResult {
  reviews: PublicAgentReview[]
  summary: AgentReviewSummary
  /**
   * True when the reviews RPCs are not reachable yet (migration not
   * applied or Supabase unconfigured). The profile then says reviews
   * are not activated instead of claiming there are none.
   */
  unavailable: boolean
}

export async function getPublicAgentReviewsServer(
  agentId: string,
): Promise<PublicAgentReviewsResult> {
  const empty: PublicAgentReviewsResult = {
    reviews: [],
    summary: { count: 0, average: null },
    unavailable: true,
  }
  if (!isSupabaseConfigured) return empty
  const [list, summary] = await Promise.all([
    supabase.rpc('public_agent_reviews', { p_agent_id: agentId }),
    supabase.rpc('public_agent_review_summary', { p_agent_id: agentId }),
  ])
  if (list.error || summary.error) {
    const error = list.error || summary.error
    if (error && !isAgentReviewsMissingError(error)) {
      console.warn('Public agent reviews unavailable:', error.message)
    }
    return empty
  }
  const summaryRows = (Array.isArray(summary.data) ? summary.data : []) as AgentReviewSummaryRow[]
  return {
    reviews: normalizePublicReviews(list.data),
    summary: summarizeReviews(summaryRows[0] ?? { review_count: 0 }),
    unavailable: false,
  }
}
