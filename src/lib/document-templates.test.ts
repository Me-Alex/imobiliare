import { describe, expect, it } from 'vitest'
import {
  DOCUMENT_TEMPLATES, DOCUMENT_TEMPLATE_DISCLAIMER, buildTemplateChecklist,
  canAddTemplateRequirements, formatPrintableChecklist, planTemplateAdditions,
  suggestedTemplateKind,
} from './document-templates'
import type { DealRequirement } from './transaction-workspace-core'

const requirement = (overrides: Partial<DealRequirement>): DealRequirement => ({
  id: 'req-1', document_type: 'ownership_title', label: 'Act de proprietate',
  responsible_role: 'OWNER', status: 'REQUIRED', document_id: null,
  client_documents: null, ...overrides,
})
const document = (status: string) => ({
  id: 'doc-1', title: 'Act', type: 'ownership_title', status, version: 1,
  signed_at: null, signature_requirement: null, document_signers: [],
})

describe('document templates', () => {
  it('preselects only from a known transaction type, never credit', () => {
    expect(suggestedTemplateKind('SALE')).toBe('sale')
    expect(suggestedTemplateKind('rent')).toBe('rent')
    expect(suggestedTemplateKind('CREDIT')).toBeNull()
    expect(suggestedTemplateKind(null)).toBeNull()
    expect(suggestedTemplateKind('')).toBeNull()
  })

  it('every item is source-labelled and framed without legal claims', () => {
    for (const items of Object.values(DOCUMENT_TEMPLATES)) {
      const types = items.map(entry => entry.documentType)
      expect(new Set(types).size).toBe(types.length)
      for (const entry of items) {
        expect(['platform', 'general']).toContain(entry.source)
        expect(entry.label.length).toBeLessThanOrEqual(180)
        expect(entry.note).not.toMatch(/obligatoriu prin lege|legea (cere|impune)|trebuie (legal|obligatoriu)/i)
      }
    }
    expect(DOCUMENT_TEMPLATE_DISCLAIMER).toMatch(/nu este consultanță juridică/)
    expect(DOCUMENT_TEMPLATE_DISCLAIMER).toMatch(/notarul, banca sau avocatul/)
  })

  it('platform items reuse the seeded/synced document types', () => {
    const sale = DOCUMENT_TEMPLATES.sale.filter(entry => entry.source === 'platform').map(entry => entry.documentType)
    expect(sale).toEqual(expect.arrayContaining([
      'client_identity', 'ownership_title', 'land_registry_excerpt',
      'fiscal_certificate', 'energy_certificate',
    ]))
    const rent = DOCUMENT_TEMPLATES.rent.map(entry => entry.documentType)
    expect(rent).toEqual(expect.arrayContaining(['rental_contract', 'handover_protocol']))
  })

  it('suggested items are not done and create no record by themselves', () => {
    const { rows, extraRequirements } = buildTemplateChecklist('sale', [])
    expect(rows.every(row => row.state === 'suggested' && !row.hasDocument && row.requirementId === null)).toBe(true)
    expect(extraRequirements).toEqual([])
  })

  it('done requires a real linked document record', () => {
    const rowsFor = (req: DealRequirement) =>
      buildTemplateChecklist('sale', [req]).rows.find(row => row.item.documentType === 'ownership_title')!
    expect(rowsFor(requirement({})).state).toBe('missing')
    expect(rowsFor(requirement({ status: 'UPLOADED', document_id: 'doc-1', client_documents: document('UPLOADED') })).state).toBe('received')
    expect(rowsFor(requirement({ status: 'APPROVED', document_id: 'doc-1', client_documents: document('APPROVED') })).state).toBe('done')
    expect(rowsFor(requirement({ status: 'APPROVED' })).state).toBe('approved-no-document')
    expect(rowsFor(requirement({ status: 'WAIVED' })).state).toBe('waived-no-document')
    expect(rowsFor(requirement({ status: 'REJECTED', document_id: 'doc-1', client_documents: document('REJECTED') })).state).toBe('blocked')
  })

  it('keeps real requirements outside the template visible', () => {
    const extra = requirement({ id: 'req-2', document_type: 'viewing_sheet', label: 'Fișă de vizionare' })
    const { extraRequirements } = buildTemplateChecklist('rent', [extra])
    expect(extraRequirements).toEqual([extra])
  })

  it('plans REQUIRED inserts only for selected, not-yet-present items', () => {
    const room = { id: 'deal-1', primary_client_id: 'client-1', owner_id: 'owner-1', agent_id: 'agent-1' }
    const planned = planTemplateAdditions({
      kind: 'credit',
      selectedTypes: ['income_proof', 'ownership_title', 'not_a_real_type'],
      requirements: [requirement({})],
      room, requestedBy: 'agent-1',
    })
    expect(planned).toHaveLength(1)
    expect(planned[0]!).toMatchObject({
      deal_id: 'deal-1', document_type: 'income_proof', responsible_role: 'CLIENT',
      assigned_to: 'client-1', requested_by: 'agent-1', status: 'REQUIRED',
    })
    expect(planned[0]!.notes).toMatch(/informare generală/)
    expect(planned[0]!.notes.length).toBeLessThanOrEqual(2000)
    expect(planTemplateAdditions({
      kind: 'credit', selectedTypes: [], requirements: [], room, requestedBy: 'agent-1',
    })).toEqual([])
  })

  it('mirrors insert RLS: admin or the room agent only', () => {
    const room = { agent_id: 'agent-1' }
    expect(canAddTemplateRequirements({ role: 'ADMIN', userId: 'x', room })).toBe(true)
    expect(canAddTemplateRequirements({ role: 'AGENT', userId: 'agent-1', room })).toBe(true)
    expect(canAddTemplateRequirements({ role: 'AGENT', userId: 'other', room })).toBe(false)
    expect(canAddTemplateRequirements({ role: 'CLIENT', userId: 'agent-1', room })).toBe(true)
    expect(canAddTemplateRequirements({ role: 'CLIENT', userId: 'client-1', room })).toBe(false)
    expect(canAddTemplateRequirements({ role: 'OWNER', userId: '', room: { agent_id: null } })).toBe(false)
  })

  it('printable text carries states, extras and the disclaimer', () => {
    const text = formatPrintableChecklist({
      kind: 'sale', title: 'Apartament Centru', printedAt: '29.12.2026',
      requirements: [
        requirement({ status: 'APPROVED', document_id: 'doc-1', client_documents: document('APPROVED') }),
        requirement({ id: 'req-2', document_type: 'viewing_sheet', label: 'Fișă de vizionare', status: 'WAIVED' }),
      ],
    })
    expect(text).toContain('[x] Act de proprietate — Finalizat, cu document în dosar')
    expect(text).toContain('[ ] Act de identitate client — Sugerat, neadăugat în dosar')
    expect(text).toContain('Fișă de vizionare — Renunțat fără document asociat')
    expect(text).toContain(DOCUMENT_TEMPLATE_DISCLAIMER)
  })
})
