// @vitest-environment jsdom
import React, { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { InactiveAccountGate } from './inactive-account-gate'
import { ProfileWorkspace } from './profile-workspace'

const state = vi.hoisted(() => ({
  user: { id: 'one' } as { id: string } | null, profile: { id: 'one', isActive: true } as { id: string; isActive: boolean } | null,
  loading: false, profileError: null as string | null, refreshProfile: vi.fn(), signOut: vi.fn(),
}))
vi.mock('@/contexts/auth-context', () => ({ useAuth: () => state }))
vi.mock('next/dynamic', () => ({ default: () => DraftProbe }))
vi.mock('@/store/use-app-store', () => ({ useAppStore: () => vi.fn() }))
vi.mock('@/components/ui/page-state', () => ({ PageState: ({ title }: { title: string }) => <p>{title}</p> }))
vi.mock('@/components/layout', () => ({
  PageContainer: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  PageShell: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}))
let root: Root
let container: HTMLDivElement
let mounts: number
function DraftProbe({ active = true }: { active?: boolean } = {}) {
  const [identity] = useState(() => ++mounts)
  return <input aria-label="Draft" data-active={active} defaultValue={`draft-${identity}`} />
}
async function render(preserveDuringRefresh = true) {
  await act(async () => root.render(<InactiveAccountGate preserveDuringRefresh={preserveDuringRefresh}><DraftProbe /></InactiveAccountGate>))
}
beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  Object.assign(state, { user: { id: 'one' }, profile: { id: 'one', isActive: true }, loading: false, profileError: null })
  mounts = 0
  container = document.createElement('div')
  root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); vi.unstubAllGlobals() })

it('retains the same form during refresh only for an already verified active identity', async () => {
  await render()
  const draft = container.querySelector('input')!
  draft.value = 'unsaved edit'
  state.loading = true
  await render()
  expect(container.querySelector('input')).toBe(draft)
  expect(container.querySelector('input')?.value).toBe('unsaved edit')
  expect(mounts).toBe(1)
})
it.each(['missing', 'changed', 'inactive', 'error'])('does not retain the form when profile verification is %s', async scenario => {
  await render()
  state.loading = true
  if (scenario === 'missing') state.profile = null
  if (scenario === 'changed') state.user = { id: 'two' }
  if (scenario === 'inactive') state.profile!.isActive = false
  if (scenario === 'error') state.profileError = 'Verification failed'
  await render()
  expect(container.querySelector('input')).toBeNull()
  state.loading = false
  await render()
  expect(container.querySelector('input')).toBeNull()
})
it('keeps the ordinary account gate loading behavior unchanged', async () => {
  await render(false)
  state.loading = true
  await render(false)
  expect(container.querySelector('input')).toBeNull()
})

async function renderWorkspace(active = true) {
  await act(async () => root.render(<ProfileWorkspace key={state.user?.id || 'anonymous'} active={active} />))
}
it('keeps a dirty editor inaccessible through failed verification, then restores it on retry', async () => {
  await renderWorkspace()
  const draft = container.querySelector('input')!
  draft.value = 'unsaved edit'
  state.profile = null
  state.profileError = 'Offline'
  await renderWorkspace()
  expect(container.querySelector('[data-profile-editor]')?.hasAttribute('hidden')).toBe(true)
  expect(container.querySelector('[data-profile-editor]')?.hasAttribute('inert')).toBe(true)
  expect(draft.dataset.active).toBe('false')
  expect(container.textContent).toContain('Ciorna este păstrată aici')
  state.profileError = null
  state.profile = { id: 'one', isActive: true }
  await renderWorkspace()
  expect(container.querySelector('input')).toBe(draft)
  expect(draft.value).toBe('unsaved edit')
  expect(draft.dataset.active).toBe('true')
  expect(container.querySelector('[data-profile-editor]')?.hasAttribute('hidden')).toBe(false)
  expect(mounts).toBe(1)
})
it('does not expose a retained editor when the account is deactivated', async () => {
  await renderWorkspace()
  state.profile!.isActive = false
  await renderWorkspace()
  expect(container.querySelector('[data-profile-editor]')?.hasAttribute('inert')).toBe(true)
  expect(container.querySelector('input')?.dataset.active).toBe('false')
  expect(container.textContent).toContain('Cont dezactivat temporar')
})
it('retains drafts offpage but clears the editor on identity change and logout', async () => {
  await renderWorkspace()
  const draft = container.querySelector('input')!
  draft.value = 'private draft'
  await renderWorkspace(false)
  expect(container.querySelector('[data-profile-workspace]')?.hasAttribute('inert')).toBe(true)
  expect(draft.dataset.active).toBe('false')
  state.user = { id: 'two' }
  state.profile = { id: 'two', isActive: true }
  await renderWorkspace()
  expect(container.querySelector('input')).not.toBe(draft)
  expect(container.querySelector('input')?.value).not.toBe('private draft')
  state.user = null
  state.profile = null
  await renderWorkspace(false)
  expect(container.querySelector('input')).toBeNull()
})
