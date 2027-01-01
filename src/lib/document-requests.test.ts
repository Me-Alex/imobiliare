import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  canRespondToRequirement,
  canReviewRequirement,
  validateCustomDocumentRequest,
  validateDocumentResponse,
  validateDocumentReview,
} from './document-requests'
import { getDealRequirementState } from './transaction-workspace-core'
import type { DealRequirement } from './transaction-workspace-core'

const room = { primary_client_id: 'client1', owner_id: 'owner1', agent_id: 'agent1' }
const requirement = (over: Partial<DealRequirement>): DealRequirement => ({
  id: 'r1', document_type: 'custom_x', label: 'Adeverință',
  responsible_role: 'CLIENT', assigned_to: 'client1', status: 'REQUIRED',
  ...over,
})

describe('document request authz mirrors', () => {
  it('only the assigned party responds, only while awaiting response', () => {
    expect(canRespondToRequirement(requirement({}), room, 'client1')).toBe(true)
    expect(canRespondToRequirement(requirement({}), room, 'owner1')).toBe(false)
    expect(canRespondToRequirement(requirement({ status: 'APPROVED' }), room, 'client1')).toBe(false)
    expect(canRespondToRequirement(
      requirement({ assigned_to: null, responsible_role: 'OWNER' }), room, 'owner1',
    )).toBe(true)
    expect(canRespondToRequirement(
      requirement({ assigned_to: null, responsible_role: 'AGENT' }), room, 'agent1',
    )).toBe(false)
  })

  it('only room agent/admin reviews, only open requests', () => {
    expect(canReviewRequirement(requirement({ status: 'UPLOADED' }), room, 'agent1', 'AGENT')).toBe(true)
    expect(canReviewRequirement(requirement({ status: 'UPLOADED' }), room, 'other', 'AGENT')).toBe(false)
    expect(canReviewRequirement(requirement({ status: 'DECLINED' }), room, 'admin1', 'ADMIN')).toBe(true)
    expect(canReviewRequirement(requirement({ status: 'APPROVED' }), room, 'agent1', 'AGENT')).toBe(false)
  })
})

describe('document request validation', () => {
  it('custom request derives a unique slug type with diacritics folded', () => {
    const result = validateCustomDocumentRequest(
      { label: 'Adeverință de venit', instructions: '', responsibleRole: 'CLIENT', dueAt: null },
      [], 'abcd1234',
    )
    expect(result).toEqual({ ok: true, documentType: 'custom_adeverinta_de_venit_abcd1234' })
    expect(validateCustomDocumentRequest(
      { label: 'ab', instructions: '', responsibleRole: 'CLIENT', dueAt: null }, [], 'x',
    )).toMatchObject({ ok: false })
  })

  it('decline/note and reject/needs-info require explanations', () => {
    expect(validateDocumentResponse('DECLINED', '', false)).toContain('Explică')
    expect(validateDocumentResponse('UPLOADED', '', false)).toContain('fișierul')
    expect(validateDocumentResponse('UPLOADED', '', true)).toBeNull()
    expect(validateDocumentReview('REJECTED', '')).toContain('obligatorie')
    expect(validateDocumentReview('APPROVED', '')).toBeNull()
  })

  it('declined/needs-info states are tracked honestly', () => {
    expect(getDealRequirementState(requirement({ status: 'DECLINED' })))
      .toMatchObject({ bucket: 'blocked', displayStatus: 'DECLINED' })
    expect(getDealRequirementState(requirement({ status: 'NEEDS_INFO' })))
      .toMatchObject({ bucket: 'missing', displayStatus: 'NEEDS_INFO' })
  })

  it('migration RPCs enforce assignee, ownership and reviewer', () => {
    const sql = readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20270101050000_document_request_response.sql'),
      'utf8',
    )
    expect(sql).toContain('respond_to_document_request')
    expect(sql).toContain('document.user_id = v_uid')
    expect(sql).toContain('review_document_request')
    expect(sql).toContain("v_room.agent_id = v_uid")
    expect(sql).toContain("'DECLINED'")
    expect(sql).toContain('revoke all on function public.respond_to_document_request')
    expect(sql).not.toMatch(/grant .* to anon/)
  })
})
