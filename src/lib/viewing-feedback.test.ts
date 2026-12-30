import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saveViewingFeedback } from './viewing-documents'

const mocks = vi.hoisted(() => ({ update: vi.fn(), result: vi.fn(), inStatus: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ update: mocks.update }) } }))
vi.mock('@/lib/documents/pdf', () => ({ createDocumentPdf: vi.fn() }))
beforeEach(() => {
  vi.clearAllMocks()
  mocks.result.mockResolvedValue({ data: { id: 'visit-one' }, error: null })
  mocks.inStatus.mockReturnValue({ select: () => ({ maybeSingle: mocks.result }) })
  mocks.update.mockReturnValue({ eq: () => ({ in: mocks.inStatus }) })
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
  it('restricts the update to completed viewings and saves structured feedback', async () => {
    const result = await saveViewingFeedback('visit-one', {
      rating: 4, feedback: '', wouldProceed: true,
      structured: { dimensions: { condition: 4, priceValue: 2 }, tags: ['luminos', 'pret-mare'] },
    })
    expect(mocks.inStatus).toHaveBeenCalledWith('status', ['COMPLETED', 'DONE'])
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      feedback_condition_rating: 4, feedback_light_rating: null,
      feedback_layout_rating: null, feedback_price_rating: 2,
      feedback_tags: ['luminos', 'pret-mare'],
    }))
    expect(result).toEqual({ structuredSaved: true })
  })
  it('pre-migration: saves legacy fields and reports structured as pending, not saved', async () => {
    mocks.result
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST204', message: "Could not find the 'feedback_tags' column of 'appointments'" } })
      .mockResolvedValueOnce({ data: { id: 'visit-one' }, error: null })
    const result = await saveViewingFeedback('visit-one', {
      rating: 4, feedback: 'Bun', wouldProceed: true,
      structured: { dimensions: { condition: 4 }, tags: [] },
    })
    expect(result).toEqual({ structuredSaved: false })
    expect(mocks.update).toHaveBeenCalledTimes(2)
    expect(mocks.update.mock.calls[1]?.[0]).not.toHaveProperty('feedback_tags')
  })
  it('rejects unknown structured tags before a request', async () => {
    await expect(saveViewingFeedback('visit-one', {
      rating: null, feedback: '', wouldProceed: true,
      structured: { dimensions: {}, tags: ['inventat' as never] },
    })).rejects.toThrow('nu este validă')
    expect(mocks.update).not.toHaveBeenCalled()
  })
  it.each([0, 6, NaN, 2.5])('rejects invalid rating %s before a request', async rating => {
    await expect(saveViewingFeedback('visit-one', { rating, feedback: '', wouldProceed: true })).rejects.toThrow('evaluare validă')
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
