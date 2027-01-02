// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CaseJourneyBar } from './case-journey-bar'

describe('CaseJourneyBar component', () => {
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

  it('renders all 4 connected stages, highlights pending signatures, and dispatches stage selection', async () => {
    const onSelectStage = vi.fn()

    await act(async () => {
      root.render(
        <CaseJourneyBar
          activeWorkspace="documents"
          propertyTitle="Penthouse Panoramic Floreasca"
          viewingStatus="completed"
          hasAcceptedOffer
          dealStage="CONTRACT"
          documentsCount={2}
          pendingSignaturesCount={1}
          onSelectStage={onSelectStage}
        />,
      )
    })

    expect(container.textContent).toContain('Penthouse Panoramic Floreasca')
    expect(container.textContent).toContain('1. Vizionare & Check-in')
    expect(container.textContent).toContain('2. Ofertă & Negociere')
    expect(container.textContent).toContain('3. Pregătire Documente')
    expect(container.textContent).toContain('4. Semnare Electronică')
    expect(container.textContent).toContain('1 de semnat')

    const currentStep = container.querySelector('button[aria-current="step"]')
    expect(currentStep?.textContent).toContain('3. Pregătire Documente')

    const signBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('4. Semnare Electronică'),
    )
    expect(signBtn).toBeTruthy()
    await act(async () => {
      signBtn!.click()
    })
    expect(onSelectStage).toHaveBeenCalledWith('signature')
  })
})
