// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlatformFlowTree } from './platform-flow-tree'
import { useAppStore } from '@/store/use-app-store'

describe('PlatformFlowTree', () => {
  let root: Root
  let container: HTMLDivElement
  const navigateToSpy = vi.fn()
  const setChatOpenSpy = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('React', React)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    navigateToSpy.mockReset()
    setChatOpenSpy.mockReset()
    useAppStore.setState({
      navigateTo: navigateToSpy,
      setChatOpen: setChatOpenSpy,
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

  it('renders persona journey tabs, 4 clear steps, and 4 complete visual tree branches', async () => {
    await act(async () => {
      root.render(<PlatformFlowTree defaultShowFullTree />)
    })

    expect(container.textContent).toContain('Cum funcționează platforma HQS, pas cu pas')
    expect(container.textContent).toContain('Cumpăr sau închiriez')
    expect(container.textContent).toContain('Vând sau dau în chirie')
    expect(container.textContent).toContain('Explorez piața & calculez')

    // All 4 tree branches must be clearly named
    expect(container.textContent).toContain('Căutare & Proprietăți')
    expect(container.textContent).toContain('Piață & Calculatoare')
    expect(container.textContent).toContain('Vizionări, Oferte & Acte')
    expect(container.textContent).toContain('Proprietari, Servicii & Suport')

    // Switch to Owner persona tab
    const ownerTab = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[role="tab"]'),
    ).find((btn) => btn.textContent?.includes('Vând sau dau în chirie'))
    expect(ownerTab).toBeTruthy()
    await act(async () => {
      ownerTab!.click()
    })
    expect(container.textContent).toContain('Află valoarea corectă a proprietății')

    // Click primary CTA on Step 1 of Owner track -> evaluare
    const evalBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find((btn) => btn.textContent?.includes('Evaluează gratuit cu AI'))
    expect(evalBtn).toBeTruthy()
    await act(async () => {
      evalBtn!.click()
    })
    expect(navigateToSpy).toHaveBeenCalledWith('evaluare')

    // Click AI Consultant leaf in visual tree -> opens chat
    const aiLeafBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find((btn) => btn.textContent?.includes('Consultant virtual AI'))
    expect(aiLeafBtn).toBeTruthy()
    await act(async () => {
      aiLeafBtn!.click()
    })
    expect(setChatOpenSpy).toHaveBeenCalledWith(true)
  })
})
