'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { normalizePublicAgents } from '@/lib/public-agents'

/**
 * Link from a listing to its agent's public profile — rendered only
 * when that agent actually opted in (the RPC returns opted-in agents
 * only). Pre-migration or opted-out: nothing renders, no placeholder.
 */
export function AgentProfileLink({ agentId }: { agentId?: string | null }) {
  const [slug, setSlug] = useState<string | null>(null)

  useEffect(() => {
    if (!agentId || !isSupabaseConfigured) return
    let cancelled = false
    void supabase.rpc('public_agent_profiles').then(({ data, error }) => {
      if (cancelled || error) return
      const match = normalizePublicAgents(data).find((agent) => agent.id === agentId)
      if (match) setSlug(match.slug)
    })
    return () => {
      cancelled = true
    }
  }, [agentId])

  if (!slug) return null
  return (
    <Link
      href={`/agenti/${slug}`}
      className="text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      Vezi profilul public al agentului
    </Link>
  )
}
