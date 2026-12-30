import { describe, expect, it } from 'vitest'
import type { ViewingDocument } from '@/lib/types'
import {
  buildVersionChains,
  canReplaceDocument,
  documentExpiry,
  documentShareExpiresAt,
  documentSharePath,
  documentShareState,
  expiryInputValue,
  generateDocumentShareToken,
  hashDocumentShareToken,
  isDocumentShareTokenFormat,
  isDocumentVaultMissingError,
  normalizeDocumentShare,
  normalizeSharedDocument,
  parseDocumentExpiryInput,
  summarizeVaultExpiry,
} from './document-vault'

const NOW = new Date('2026-12-30T10:00:00Z')

function doc(partial: Partial<ViewingDocument>): ViewingDocument {
  return {
    id: 'doc-1',
    appointmentId: 'appt-1',
    propertyId: null,
    templateId: null,
    userId: 'owner-1',
    title: 'Carte de identitate',
    docType: 'id_card',
    status: 'UPLOADED',
    visibility: 'AGENT',
    storageBucket: 'client-documents',
    storagePath: 'owner-1/appt-1/doc-1/v1-ci.pdf',
    fileName: 'ci.pdf',
    fileType: 'application/pdf',
    byteSize: 1024,
    checksum: null,
    version: 1,
    uploadedAt: '2026-12-01T10:00:00Z',
    lockedAt: null,
    signedAt: null,
    signatureLevel: null,
    signatureRequirement: 'SIMPLE',
    templateName: null,
    templateVersion: null,
    legalVersion: null,
    consumerContract: false,
    fiscalRegistrationDueAt: null,
    retentionUntil: null,
    expiresAt: null,
    supersedesDocumentId: null,
    signers: [],
    events: [],
    ...partial,
  }
}

describe('documentExpiry — declared only, never invented', () => {
  it('null/invalid expiry is unknown, not valid', () => {
    expect(documentExpiry(null, NOW).state).toBe('unknown')
    expect(documentExpiry(undefined, NOW).state).toBe('unknown')
    expect(documentExpiry('not-a-date', NOW).state).toBe('unknown')
    expect(documentExpiry(null, NOW).label).toContain('necunoscută')
  })

  it('past expiry is expired, labelled as declared', () => {
    const expiry = documentExpiry('2026-12-01T21:59:59Z', NOW)
    expect(expiry.state).toBe('expired')
    expect(expiry.label).toContain('Expirat')
    expect(expiry.label).toContain('declarată')
  })

  it('expiry within 30 days is expiring; beyond is valid', () => {
    expect(documentExpiry('2027-01-15T21:59:59Z', NOW).state).toBe('expiring')
    expect(documentExpiry('2027-06-15T21:59:59Z', NOW).state).toBe('valid')
  })

  it('summary counts current documents only', () => {
    const summary = summarizeVaultExpiry([
      doc({ id: 'a', expiresAt: '2026-01-01T00:00:00Z' }),
      doc({ id: 'b', expiresAt: '2027-01-10T00:00:00Z' }),
      doc({ id: 'c', expiresAt: '2028-01-10T00:00:00Z' }),
      doc({ id: 'd' }),
      doc({ id: 'e', status: 'SUPERSEDED', expiresAt: '2026-01-01T00:00:00Z' }),
    ], NOW)
    expect(summary).toEqual({ expired: 1, expiring: 1, valid: 1, unknown: 1 })
  })
})

describe('parseDocumentExpiryInput', () => {
  it('empty clears, past dates are recorded honestly', () => {
    expect(parseDocumentExpiryInput('')).toEqual({ expiresAt: null })
    expect(parseDocumentExpiryInput('2020-05-01')).toEqual({
      expiresAt: '2020-05-01T20:59:59.000Z',
    })
  })

  it('rejects malformed and impossible dates', () => {
    expect(parseDocumentExpiryInput('01.05.2027')).toHaveProperty('error')
    expect(parseDocumentExpiryInput('2027-02-31')).toHaveProperty('error')
  })

  it('round-trips through the date input value', () => {
    const parsed = parseDocumentExpiryInput('2027-05-01')
    if (!('expiresAt' in parsed) || !parsed.expiresAt) throw new Error('expected date')
    expect(expiryInputValue(parsed.expiresAt)).toBe('2027-05-01')
    expect(expiryInputValue(null)).toBe('')
  })
})

describe('buildVersionChains — real records only', () => {
  it('orders a replacement chain oldest to newest', () => {
    const v1 = doc({ id: 'v1', status: 'SUPERSEDED' })
    const v2 = doc({ id: 'v2', version: 2, status: 'SUPERSEDED', supersedesDocumentId: 'v1' })
    const v3 = doc({ id: 'v3', version: 3, supersedesDocumentId: 'v2' })
    const chains = buildVersionChains([v3, v1, v2])
    expect(chains).toHaveLength(1)
    expect(chains[0]?.versions.map((version) => version.id)).toEqual(['v1', 'v2', 'v3'])
    expect(chains[0]?.current.id).toBe('v3')
  })

  it('unlinked documents stay separate; dangling links start a chain', () => {
    const chains = buildVersionChains([
      doc({ id: 'a' }),
      doc({ id: 'b', version: 2, supersedesDocumentId: 'missing' }),
    ])
    expect(chains).toHaveLength(2)
    expect(chains.every((chain) => chain.versions.length === 1)).toBe(true)
  })
})

describe('canReplaceDocument', () => {
  it('owner may replace own unlocked unsigned document', () => {
    expect(canReplaceDocument(doc({}), 'owner-1')).toBe(true)
  })

  it('never for others, signed, locked or superseded documents', () => {
    expect(canReplaceDocument(doc({}), 'someone-else')).toBe(false)
    expect(canReplaceDocument(doc({ status: 'SIGNED' }), 'owner-1')).toBe(false)
    expect(canReplaceDocument(doc({ status: 'PARTIALLY_SIGNED' }), 'owner-1')).toBe(false)
    expect(canReplaceDocument(doc({ lockedAt: '2026-12-02T00:00:00Z' }), 'owner-1')).toBe(false)
    expect(canReplaceDocument(doc({ status: 'SUPERSEDED' }), 'owner-1')).toBe(false)
  })
})

describe('document shares', () => {
  it('token format, hash-only storage shape and path', async () => {
    const token = generateDocumentShareToken((length) => new Uint8Array(length).fill(7))
    expect(isDocumentShareTokenFormat(token)).toBe(true)
    expect(isDocumentShareTokenFormat('hqs_doc_short')).toBe(false)
    expect(isDocumentShareTokenFormat(token.replace('hqs_doc_', 'hqs_tenant_'))).toBe(false)
    const hash = await hashDocumentShareToken(token)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toContain(token)
    expect(documentSharePath(token)).toBe(`/document-partajat/${token}`)
  })

  it('share expiry is mandatory and bounded to the offered lifetimes', () => {
    expect(documentShareExpiresAt(1, NOW)).toBe('2026-12-31T10:00:00.000Z')
    expect(documentShareExpiresAt(30, NOW)).toBe('2027-01-29T10:00:00.000Z')
  })

  it('state: revoked wins, past expiry is expired', () => {
    const base = { expiresAt: '2027-01-06T10:00:00Z', revokedAt: null }
    expect(documentShareState(base, NOW)).toBe('active')
    expect(documentShareState({ ...base, revokedAt: '2026-12-30T11:00:00Z' }, NOW)).toBe('revoked')
    expect(documentShareState({ ...base, expiresAt: '2026-12-29T10:00:00Z' }, NOW)).toBe('expired')
  })

  it('normalizes share and shared-document rows defensively', () => {
    expect(normalizeDocumentShare({ id: 's1' })).toBeNull()
    expect(normalizeDocumentShare({
      id: 's1', document_id: 'd1', label: 'Notar',
      expires_at: '2027-01-06T10:00:00Z', revoked_at: null, created_at: '2026-12-30T10:00:00Z',
    })?.label).toBe('Notar')
    expect(normalizeSharedDocument({ title: 'CI' })).toBeNull()
    const shared = normalizeSharedDocument({
      title: 'CI', doc_type: 'id_card', file_name: 'ci.pdf', byte_size: 10,
      version: 2, status: 'UPLOADED', document_expires_at: null,
      share_expires_at: '2027-01-06T10:00:00Z',
    })
    expect(shared?.documentExpiresAt).toBeNull()
    expect(shared?.version).toBe(2)
  })
})

describe('isDocumentVaultMissingError', () => {
  it('detects missing column/table/RPC, not real failures', () => {
    expect(isDocumentVaultMissingError({ code: '42703', message: 'column expires_at does not exist' })).toBe(true)
    expect(isDocumentVaultMissingError({ code: 'PGRST205', message: 'document_shares' })).toBe(true)
    expect(isDocumentVaultMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isDocumentVaultMissingError(null)).toBe(false)
  })
})
