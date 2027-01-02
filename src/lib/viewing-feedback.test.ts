import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saveViewingFeedback } from './viewing-documents'

const mocks = vi.hoisted(() => ({ update: vi.fn(), result: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ update: mocks.update }) } }))
vi.mock('@/lib/documents/pdf', () => ({ createDocumentPdf: vi.fn() }))
beforeEach(() => {
  vi.clearAllMocks()
  mocks.result.mockResolvedValue({ data: { id: 'visit-one' }, error: null })
  mocks.update.mockReturnValue({ eq: () => ({ select: () => ({ maybeSingle: mocks.result }) }) })
})
describe('viewing feedback persistence', () => {
  it('saves unrated feedback without overwriting appointment notes', async () => {
    await saveViewingFeedback('visit-one', { rating: null, feedback: '  Comentariu fără stele  ', wouldProceed: false })
    expect(mocks.update).toHaveBeenCalledWith({ rating: null, feedback: 'Comentariu fără stele', would_proceed: false, updated_at: expect.any(String) })
  })
  it('preserves explicitly requested note changes for existing callers', async () => {
    await saveViewingFeedback('visit-one', { rating: 5, feedback: '', wouldProceed: true, notes: ' Detalii ' })
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ notes: 'Detalii', feedback: null }))
  })
  it('does not report success when no permitted row was updated', async () => {
    mocks.result.mockResolvedValue({ data: null, error: null })
    await expect(saveViewingFeedback('visit-one', { rating: null, feedback: '', wouldProceed: true })).rejects.toThrow('Decizia nu a fost salvată')
  })
  it('surfaces a failed request so the form can retain its draft', async () => {
    mocks.result.mockResolvedValue({ data: null, error: { message: 'Offline' } })
    await expect(saveViewingFeedback('visit-one', { rating: null, feedback: '', wouldProceed: true })).rejects.toThrow('Offline')
  })
  it.each([0, 6, NaN, 2.5])('rejects invalid rating %s before a request', async rating => {
    await expect(saveViewingFeedback('visit-one', { rating, feedback: '', wouldProceed: true })).rejects.toThrow('evaluare validă')
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
