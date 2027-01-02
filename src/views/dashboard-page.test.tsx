// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AccountProfile } from '@/contexts/auth-context'
import { DashboardPage } from './dashboard-page'
import { useAppStore } from '@/store/use-app-store'

const baseProfile = (role: AccountProfile['role'] = 'CLIENT'): AccountProfile => ({
  id: 'user-1',
  role,
  isActive: true,
  fullName: role === 'ADMIN' ? 'Admin Demo' : 'Elena Marinescu',
  email: role === 'ADMIN' ? 'admin@hqsimobiliare.ro' : 'client@hqsimobiliare.ro',
  phone: '',
  bio: '',
  avatarUrl: '',
  companyName: '',
  licenseNumber: '',
  notificationPreferences: {},
  displayPreferences: {},
})

const mockAuth = vi.hoisted(() => ({
  user: { id: 'user-1', email: 'client@hqsimobiliare.ro' } as { id: string; email: string } | null,
  profile: null as AccountProfile | null,
  loading: false,
}))

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => mockAuth,
}))

vi.mock('@/lib/viewing-documents', () => ({
  listViewings: vi.fn().mockResolvedValue([]),
}))

vi.mock('@/lib/transaction-workspace', () => ({
  fetchDealRooms: vi.fn().mockResolvedValue([]),
}))

describe('DashboardPage visual flow hub & admin-only platform map', () => {
  let root: Root
  let container: HTMLDivElement
  const navigateToSpy = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('React', React)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    navigateToSpy.mockReset()
    mockAuth.user = { id: 'user-1', email: 'client@hqsimobiliare.ro' }
    mockAuth.profile = baseProfile('CLIENT')
    useAppStore.setState({
      navigateTo: navigateToSpy,
      favorites: ['prop-1'],
      balance: 120,
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it('hides Harta platformei for non-admin roles while preserving the visual account flow', async () => {
    await act(async () => {
      root.render(<DashboardPage />)
    })

    expect(container.textContent).toContain('Parcursul meu pe HQS Imobiliare')
    expect(container.textContent).toContain('Spațiu Client')
    expect(container.textContent).toContain('Pasul recomandat acum')
    expect(container.textContent).toContain('Transformă o favorită într-o vizionare')
    expect(container.textContent).toContain('Vizionări')
    expect(container.textContent).toContain('Oferte')
    expect(container.textContent).toContain('Acte')
    expect(container.textContent).not.toContain('HQS Monede')
    expect(container.textContent).not.toContain('Toate instrumentele contului tău')

    // Platform map button MUST NOT be visible to CLIENT
    expect(container.textContent).not.toContain('Harta completă a platformei')
    expect(container.textContent).not.toContain('Arborele complet al platformei HQS Imobiliare')
  })

  it('exposes Harta platformei exclusively when authenticated as ADMIN', async () => {
    mockAuth.user = { id: 'user-1', email: 'admin@hqsimobiliare.ro' }
    mockAuth.profile = baseProfile('ADMIN')

    await act(async () => {
      root.render(<DashboardPage />)
    })

    expect(container.textContent).toContain('Spațiu Administrator')
    const treeBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find((btn) => btn.textContent?.includes('Harta completă a platformei'))
    expect(treeBtn).toBeTruthy()
    await act(async () => {
      treeBtn!.click()
    })
    expect(container.textContent).toContain('Arborele complet al platformei HQS Imobiliare')
  })
})
