// @vitest-environment jsdom
import React, { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AccountProfile } from '@/contexts/auth-context'
import { TransactionAccountWorkspace } from './transaction-account-workspace'

const auth = vi.hoisted(() => ({
  user: { id: 'one' } as { id: string } | null,
  profile: null as AccountProfile | null,
  loading: false,
  profileError: null as string | null,
  refreshProfile: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('@/contexts/auth-context', () => ({ useAuth: () => auth }))
vi.mock('next/dynamic', () => ({ default: () => EditorProbe }))
vi.mock('@/store/use-app-store', () => ({ useAppStore: () => vi.fn() }))
vi.mock('@/components/ui/page-state', () => ({ PageState: ({ title }: { title: string }) => <p>{title}</p> }))
vi.mock('@/components/layout', () => ({
  PageContainer: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  PageShell: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}))

let container: HTMLDivElement
let root: Root
let mounts: number

function profile(id = 'one', role: AccountProfile['role'] = 'AGENT'): AccountProfile {
  return {
    id, role, isActive: true, fullName: `Person ${id}`, email: '', phone: '', bio: '',
    avatarUrl: '', companyName: '', licenseNumber: '', publicProfile: false, publicSlug: '',
    notificationPreferences: {}, displayPreferences: {},
  }
}

function EditorProbe({ active, profileSnapshot }: { active: boolean; profileSnapshot?: AccountProfile }) {
  const [instance] = useState(() => ++mounts)
  return <input aria-label="Transaction draft" data-active={active} data-profile-id={profileSnapshot?.id}
    data-role={profileSnapshot?.role} defaultValue={`draft-${instance}`} />
}

async function render(active = true) {
  await act(async () => root.render(<TransactionAccountWorkspace key={`transactions:${auth.user?.id || 'anonymous'}`} active={active} />))
}

beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  Object.assign(auth, { user: { id: 'one' }, profile: profile(), loading: false, profileError: null })
  mounts = 0
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
})

it('does not create an editor before the transaction page is first opened', async () => {
  await render(false)
  expect(container.querySelector('input')).toBeNull()
  expect(mounts).toBe(0)
  await render()
  expect(container.querySelector('input')?.dataset.active).toBe('true')
  expect(mounts).toBe(1)
})

it('retains the same draft across pages while making its workspace hidden, inert and inactive', async () => {
  await render()
  const draft = container.querySelector('input')!
  draft.value = 'Unsaved counteroffer conditions'
  await render(false)
  const workspace = container.querySelector('[data-transaction-account-workspace]')!
  expect(workspace.hasAttribute('hidden')).toBe(true)
  expect(workspace.hasAttribute('inert')).toBe(true)
  expect(draft.dataset.active).toBe('false')
  await render()
  expect(container.querySelector('input')).toBe(draft)
  expect(draft.value).toBe('Unsaved counteroffer conditions')
  expect(draft.dataset.active).toBe('true')
  expect(workspace.hasAttribute('hidden')).toBe(false)
  expect(workspace.hasAttribute('inert')).toBe(false)
  expect(mounts).toBe(1)
})

it.each(['loading', 'verification error', 'profile mismatch'])('hides a retained draft during %s and restores it after successful verification', async reason => {
  await render()
  const draft = container.querySelector('input')!
  draft.value = 'Private draft'
  if (reason === 'loading') auth.loading = true
  if (reason === 'verification error') { auth.profile = null; auth.profileError = 'Offline' }
  if (reason === 'profile mismatch') auth.profile = profile('another-person')
  await render()
  const editor = container.querySelector('[data-transaction-editor]')!
  expect(editor.hasAttribute('hidden')).toBe(true)
  expect(editor.hasAttribute('inert')).toBe(true)
  expect(container.querySelector('input')).toBe(draft)
  expect(draft.dataset.active).toBe('false')
  expect(draft.dataset.profileId).toBe('one')
  auth.loading = false
  auth.profileError = null
  auth.profile = profile()
  await render()
  expect(container.querySelector('input')).toBe(draft)
  expect(draft.value).toBe('Private draft')
  expect(draft.dataset.active).toBe('true')
  expect(editor.hasAttribute('hidden')).toBe(false)
  expect(editor.hasAttribute('inert')).toBe(false)
  expect(mounts).toBe(1)
})

it('keeps the editor inaccessible when the same account is deactivated', async () => {
  await render()
  const draft = container.querySelector('input')!
  auth.profile = { ...profile(), isActive: false }
  await render()
  expect(container.querySelector('[data-transaction-editor]')?.hasAttribute('inert')).toBe(true)
  expect(draft.dataset.active).toBe('false')
  expect(container.textContent).toContain('Cont dezactivat temporar')
})

it('clears the old editor on logout and starts a separate draft for the next identity', async () => {
  await render()
  const previousDraft = container.querySelector('input')!
  previousDraft.value = 'Previous account private data'
  auth.user = null
  auth.profile = null
  await render(false)
  expect(container.querySelector('input')).toBeNull()
  auth.user = { id: 'two' }
  auth.profile = profile('two')
  await render()
  const nextDraft = container.querySelector('input')!
  expect(nextDraft).not.toBe(previousDraft)
  expect(nextDraft.value).not.toBe('Previous account private data')
  expect(nextDraft.dataset.profileId).toBe('two')
  expect(mounts).toBe(2)
})

it('passes only the newly verified role to the inner page after a role change', async () => {
  await render()
  const editor = container.querySelector('input')!
  expect(editor.dataset.role).toBe('AGENT')
  auth.loading = true
  auth.profile = profile('one', 'OWNER')
  await render()
  expect(editor.dataset.active).toBe('false')
  expect(editor.dataset.role).toBe('AGENT')
  auth.loading = false
  await render()
  expect(editor.dataset.role).toBe('OWNER')
  expect(editor.dataset.active).toBe('true')
})

it('does not expose the previous identity while the new user profile is still arriving', async () => {
  await render()
  const previousDraft = container.querySelector('input')!
  previousDraft.value = 'Private offer'
  auth.user = { id: 'two' }
  await render()
  expect(container.querySelector('input')).toBeNull()
  auth.profile = profile('two')
  await render()
  const nextDraft = container.querySelector('input')!
  expect(nextDraft).not.toBe(previousDraft)
  expect(nextDraft.value).not.toBe('Private offer')
  expect(nextDraft.dataset.profileId).toBe('two')
})
