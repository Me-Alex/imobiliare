import { describe, expect, it } from 'vitest'
import { canServeDemoData, dataUnavailableBody, isDataConfigured, isExplicitDemoMode } from './data-source'

const configured = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
}

describe('demo data policy', () => {
  it('allows demo only when explicitly enabled or entirely unconfigured', () => {
    expect(canServeDemoData({})).toBe(true)
    expect(canServeDemoData({ ...configured, NEXT_PUBLIC_DEMO_MODE: '1' })).toBe(true)
    expect(canServeDemoData({ ...configured, NEXT_PUBLIC_DEMO_MODE: 'true' })).toBe(true)
    expect(canServeDemoData(configured)).toBe(false)
    expect(canServeDemoData({ DATABASE_URL: 'file:./dev.db' })).toBe(false)
    expect(canServeDemoData({ ...configured, NEXT_PUBLIC_DEMO_MODE: '0' })).toBe(false)
  })

  it('treats partial Supabase config as unconfigured', () => {
    expect(isDataConfigured({ NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co' })).toBe(false)
    expect(isExplicitDemoMode({ NEXT_PUBLIC_DEMO_MODE: ' yes ' })).toBe(false)
  })

  it('exposes a stable unavailable error body without internals', () => {
    expect(dataUnavailableBody()).toEqual({
      error: 'Datele sunt temporar indisponibile. Încearcă din nou peste câteva minute.',
      code: 'data_unavailable',
    })
  })
})
