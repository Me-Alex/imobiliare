// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { VizionareFeedbackDialog } from './vizionare-feedback-dialog'
import type { Vizionare } from '@/lib/types'

const success = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { success } }))
// Portal geometry is covered by Playwright; keep this lifecycle check independent of it.
vi.mock('@/components/ui/dialog', () => ({ Dialog: ({ children }: React.PropsWithChildren) => <>{children}</> }))
vi.mock('./viewing-dialog-content', () => ({ ViewingDialogContent: ({ children, footer }: React.PropsWithChildren<{ footer: React.ReactNode }>) => <>{children}{footer}</> }))
let root: Root
let container: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  success.mockClear()
  container = document.createElement('div')
  root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); vi.unstubAllGlobals() })

it.each(['resolve', 'reject'] as const)('ignores a late %s after leaving a pending feedback form', async result => {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const pending = new Promise<void>((done, fail) => { resolve = done; reject = fail })
  const onSaved = vi.fn(() => pending)
  const onOpenChange = vi.fn()
  const viewing = { id: 'first', propertyTitle: 'Prima vizită', wouldProceed: true } as Vizionare
  await act(async () => root.render(<VizionareFeedbackDialog open vizionare={viewing} onOpenChange={onOpenChange} onSaved={onSaved} />))
  await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(onSaved).toHaveBeenCalledTimes(1)
  // A new viewing must not receive the previous viewing's close/error/success effects.
  await act(async () => root.render(<VizionareFeedbackDialog key="second" open vizionare={{ ...viewing, id: 'second' }} onOpenChange={onOpenChange} onSaved={vi.fn()} />))
  await act(async () => { if (result === 'resolve') resolve(); else reject(new Error('Late failure')); await pending.catch(() => {}) })
  expect(success).not.toHaveBeenCalled()
  expect(onOpenChange).not.toHaveBeenCalled()
  expect(container.querySelector('[role="alert"]')).toBeNull()
  expect(container.querySelector('form')).not.toBeNull()
})
