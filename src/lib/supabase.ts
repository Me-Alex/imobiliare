import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { supabaseFetch } from './supabase-fetch'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export function createAuthenticatedSupabaseClient(accessToken: string): SupabaseClient {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured')

  return createClient(supabaseUrl, supabaseAnonKey, {
    global: { fetch: supabaseFetch, headers: { Authorization: `Bearer ${accessToken}` } },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}

let _supabase: SupabaseClient | null = null

function getSupabase(): SupabaseClient {
  if (_supabase) return _supabase

  const isBrowser = typeof window !== 'undefined'

  if (!isSupabaseConfigured) {
    // Return a no-op dummy client that won't crash but all calls return errors
    _supabase = createClient('https://placeholder.supabase.co', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBsYWNlaG9sZGVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE2NDYzNjEwMTcsImV4cCI6MTk2MTkzNzAxN30.placeholder')
    return _supabase
  }

  _supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { fetch: supabaseFetch },
    auth: {
      persistSession: isBrowser,
      autoRefreshToken: isBrowser,
      detectSessionInUrl: isBrowser,
    },
  })
  return _supabase
}

// Lazy accessor — safe even if env vars are missing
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
 * matching). Returns null when SUPABASE_SERVICE_ROLE_KEY is not set —
 * callers must report that state, never fall back to anon reads of
 * private tables. The key must only ever be a Worker secret, never
 * NEXT_PUBLIC_* and never sent to the browser.
 */
export function createServiceRoleSupabaseClient(): SupabaseClient | null {
  if (typeof window !== 'undefined') return null
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  if (!isSupabaseConfigured || !serviceRoleKey) return null
  return createClient(supabaseUrl, serviceRoleKey, {
    global: { fetch: supabaseFetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}
