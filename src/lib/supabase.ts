import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { supabaseFetch } from './supabase-fetch'

const RETIRED_SUPABASE_HOST = 'spmapzhlcwhzfrxuvgxd.supabase.co'
const DEFAULT_ANON_KEY = 'sb_publishable_hqs_d1_edge_gateway'

function usesSelfHostedGateway(rawUrl: string): boolean {
  return !rawUrl || rawUrl.endsWith('/api/sb') || rawUrl.includes(RETIRED_SUPABASE_HOST)
}

export function resolveSupabaseUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '')
  if (usesSelfHostedGateway(configured)) {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/api/sb`
    }
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://hqsimobiliare.ro').trim().replace(/\/+$/, '')
    return `${siteUrl}/api/sb`
  }
  return configured
}

export function resolveSupabaseAnonKey(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim() || DEFAULT_ANON_KEY
}

export const isSupabaseConfigured = true

export function createAuthenticatedSupabaseClient(accessToken: string): SupabaseClient {
  return createClient(resolveSupabaseUrl(), resolveSupabaseAnonKey(), {
    global: { fetch: supabaseFetch, headers: { Authorization: `Bearer ${accessToken}` } },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}

let _supabase: SupabaseClient | null = null
let _supabaseUrlUsed: string | null = null

function getSupabase(): SupabaseClient {
  const targetUrl = resolveSupabaseUrl()
  if (_supabase && _supabaseUrlUsed === targetUrl) return _supabase

  const isBrowser = typeof window !== 'undefined'

  _supabase = createClient(targetUrl, resolveSupabaseAnonKey(), {
    global: { fetch: supabaseFetch },
    auth: {
      persistSession: isBrowser,
      autoRefreshToken: isBrowser,
      detectSessionInUrl: isBrowser,
    },
  })
  _supabaseUrlUsed = targetUrl
  return _supabase
}

// Lazy accessor — safe across SSR and browser hydration
export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const client = getSupabase()
    const value = (client as unknown as Record<string | symbol, unknown>)[prop]
    if (typeof value === 'function') {
      return value.bind(client)
    }
    return value
  },
})

/**
 * Service-role client for server-only jobs (alert runner saved-search
 * matching, shared document downloads). Returns null when
 * SUPABASE_SERVICE_ROLE_KEY is not set — callers must report that state,
 * never fall back to anon reads of private tables.
 */
export function createServiceRoleSupabaseClient(): SupabaseClient | null {
  if (typeof window !== 'undefined') return null
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  if (!serviceRoleKey) return null
  return createClient(resolveSupabaseUrl(), serviceRoleKey, {
    global: { fetch: supabaseFetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}
