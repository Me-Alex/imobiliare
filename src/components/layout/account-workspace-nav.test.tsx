// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountWorkspaceNavContent } from './account-workspace-nav'

describe('AccountWorkspaceNavContent', () => {
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    vi.stubGlobal('React', React)
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it('renders one numbered CLIENT step bar without Monede or a second menu', async () => {
    const onNavigate = vi.fn()
    await act(async () => {
      root.render(
        <AccountWorkspaceNavContent
          role="CLIENT"
          currentPage="vizionarile-mele"
          onNavigate={onNavigate}
        />,
      )
    })

    expect(container.textContent).toContain('Spațiu Client')
    expect(container.textContent).toContain('Parcursul meu')
    expect(container.textContent).toContain('1Vizionări')
    expect(container.textContent).toContain('2Oferte')
    expect(container.textContent).toContain('3Acte')
    expect(container.textContent).not.toContain('Monede')
    expect(container.textContent).not.toContain('Toate secțiunile')
    expect(container.textContent).toContain('Programează vizionare')
    const nav = container.querySelector('nav[aria-label="Acces rapid în cont"]')
    expect(nav?.className).toContain('flex-wrap')

    const activeBtn = container.querySelector('button[aria-current="page"]')
    expect(activeBtn?.textContent).toContain('Vizionări')

    const parcursBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('nav[aria-label="Acces rapid în cont"] button'),
    ).find((b) => b.textContent?.includes('Parcursul meu'))
    expect(parcursBtn).toBeTruthy()
    await act(async () => {
      parcursBtn!.click()
    })
    expect(onNavigate).toHaveBeenCalledWith('dashboard')
  })

  it('uses the same numbered steps for OWNER, AGENT, and ADMIN', async () => {
    const onNavigate = vi.fn()
    await act(async () => {
      root.render(
        <AccountWorkspaceNavContent
          role="OWNER"
          currentPage="dashboard"
          onNavigate={onNavigate}
        />,
      )
    })
    expect(container.textContent).toContain('Spațiu Proprietar')
    expect(container.textContent).toContain('1Anunțuri')
    expect(container.textContent).toContain('2Statistici')
    expect(container.textContent).toContain('3Vizionări')
    expect(container.textContent).toContain('4Oferte')
    expect(container.textContent).toContain('5Acte')
    expect(container.textContent).not.toContain('Monede')
    expect(container.textContent).toContain('Publică anunț')

    await act(async () => {
      root.render(
        <AccountWorkspaceNavContent
          role="AGENT"
          currentPage="dashboard"
          onNavigate={onNavigate}
        />,
      )
    })
    expect(container.textContent).toContain('1Program')
    expect(container.textContent).toContain('2Clienți')
    expect(container.textContent).toContain('5Acte')

    await act(async () => {
      root.render(
        <AccountWorkspaceNavContent
          role="ADMIN"
          currentPage="dashboard"
          onNavigate={onNavigate}
        />,
      )
    })
    expect(container.textContent).toContain('1Administrare')
    expect(container.textContent).toContain('2Clienți')
    expect(container.textContent).toContain('3Acte')
    expect(container.textContent).toContain('4Oferte')
  })
})
