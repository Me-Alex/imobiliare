import { describe, expect, it } from 'vitest'
import {
  AUDIT_COVERAGE_GAPS,
  auditDateBounds,
  auditEntriesToCsv,
  auditPagination,
  escapeIlikePattern,
  isAuditTableMissingError,
  knownAuditActions,
  mapAdminAuditRow,
  mapDocumentAuditRow,
  parseAuditLogQuery,
  sanitizeAuditDetails,
  type AuditEntry,
} from '@/lib/admin-audit-log'

function params(query: string): URLSearchParams {
  return new URLSearchParams(query)
}

describe('parseAuditLogQuery', () => {
  it('defaults to admin source, page 1, json', () => {
    const result = parseAuditLogQuery(params(''))
    expect(result).toEqual({
      ok: true,
      query: {
        source: 'admin', actor: null, action: null, from: null, to: null,
        page: 1, pageSize: 25, format: 'json',
      },
    })
  })

  it('normalizes action and clamps pageSize to the max', () => {
    const result = parseAuditLogQuery(params('action=update_user&pageSize=500&page=3&format=csv'))
    expect(result.ok && result.query.action).toBe('UPDATE_USER')
    expect(result.ok && result.query.pageSize).toBe(100)
    expect(result.ok && result.query.page).toBe(3)
    expect(result.ok && result.query.format).toBe('csv')
  })

  it('rejects unknown source/format, bad page and inverted dates', () => {
    expect(parseAuditLogQuery(params('source=deals')).ok).toBe(false)
    expect(parseAuditLogQuery(params('format=xlsx')).ok).toBe(false)
    expect(parseAuditLogQuery(params('page=0')).ok).toBe(false)
    expect(parseAuditLogQuery(params('page=1.5')).ok).toBe(false)
    expect(parseAuditLogQuery(params('from=2026-02-30')).ok).toBe(false)
    expect(parseAuditLogQuery(params('from=2026-12-02&to=2026-12-01')).ok).toBe(false)
    expect(parseAuditLogQuery(params('action=drop;table')).ok).toBe(false)
  })

  it('requires a UUID actor for the document source, email fragment for admin', () => {
    expect(parseAuditLogQuery(params('source=document&actor=admin@example.ro')).ok).toBe(false)
    const uuid = '123e4567-e89b-42d3-a456-426614174000'
    const ok = parseAuditLogQuery(params(`source=document&actor=${uuid}`))
    expect(ok.ok && ok.query.actor).toBe(uuid)
    expect(parseAuditLogQuery(params('actor=admin@')).ok).toBe(true)
  })
})

describe('auditDateBounds / escapeIlikePattern', () => {
  it('treats from/to as inclusive UTC days', () => {
    expect(auditDateBounds({ from: '2026-12-01', to: '2026-12-31' })).toEqual({
      gte: '2026-12-01T00:00:00.000Z',
      lt: '2027-01-01T00:00:00.000Z',
    })
    expect(auditDateBounds({ from: null, to: null })).toEqual({ gte: null, lt: null })
  })

  it('escapes ILIKE wildcards in the actor fragment', () => {
    expect(escapeIlikePattern('a%b_c\\d')).toBe('a\\%b\\_c\\\\d')
  })
})

describe('sanitizeAuditDetails (privacy allowlist)', () => {
  it('keeps allowlisted scalars, drops notes/PII/secrets and reports keys', () => {
    const { details, redactedKeys } = sanitizeAuditDetails({
      decision: 'REJECTED',
      previousStatus: 'UNVERIFIED',
      note: 'Clientul Ion Popescu, 07xx, a cerut…',
      email: 'ion@example.ro',
      token: 'secret-value',
      nested: { status: 'X' },
    })
    expect(details).toEqual({ decision: 'REJECTED', previousStatus: 'UNVERIFIED' })
    expect(redactedKeys).toEqual(['email', 'nested', 'note', 'token'])
    expect(JSON.stringify(details)).not.toContain('Popescu')
  })

  it('caps strings and tolerates non-object details', () => {
    expect(sanitizeAuditDetails({ status: 'x'.repeat(500) }).details.status).toHaveLength(120)
    expect(sanitizeAuditDetails(null)).toEqual({ details: {}, redactedKeys: [] })
    expect(sanitizeAuditDetails('nope')).toEqual({ details: {}, redactedKeys: [] })
    expect(sanitizeAuditDetails({ agent_id: { id: 1 } }).redactedKeys).toEqual(['agent_id'])
  })
})

describe('row mappers', () => {
  it('maps admin rows with actor email and sanitized details', () => {
    const entry = mapAdminAuditRow({
      id: 'a1', action: 'UPDATE_USER', entity: 'profile', entity_id: 'u1',
      actor: 'admin@hqs.ro', created_at: '2026-12-30T10:00:00Z',
      details: { role: 'AGENT', previousRole: 'CLIENT', note: 'hidden' },
    })
    expect(entry).toMatchObject({
      source: 'admin', actor: 'admin@hqs.ro', action: 'UPDATE_USER',
      entity: 'profile', entityId: 'u1', redactedKeys: ['note'],
    })
  })

  it('maps document rows without ip/user-agent fields', () => {
    const entry = mapDocumentAuditRow({
      id: 'd1', document_id: 'doc1', action: 'VERIFY',
      performed_by: '123e4567-e89b-42d3-a456-426614174000',
      performed_at: '2026-12-30T10:00:00Z',
      metadata: { reason: 'free text', status: 'VERIFIED' },
    })
    expect(entry.entity).toBe('document')
    expect(entry.details).toEqual({ status: 'VERIFIED' })
    expect(entry.redactedKeys).toEqual(['reason'])
    expect(Object.keys(entry)).not.toContain('ip_address')
  })
})

describe('auditPagination', () => {
  it('reports exact total, range and basis', () => {
    const page = auditPagination('admin', 2, 25, 60, 25)
    expect(page).toMatchObject({
      total: 60, totalPages: 3, rangeFrom: 26, rangeTo: 50,
      hasPrevious: true, hasNext: true,
    })
    expect(page.basis).toContain('admin_audit_log')
    expect(page.basis).toContain('exact')
  })

  it('handles empty and last-page results', () => {
    expect(auditPagination('document', 1, 25, 0, 0)).toMatchObject({
      totalPages: 0, rangeFrom: 0, rangeTo: 0, hasNext: false,
    })
    expect(auditPagination('admin', 3, 25, 60, 10)).toMatchObject({
      rangeFrom: 51, rangeTo: 60, hasNext: false,
    })
  })
})

describe('auditEntriesToCsv (injection escaping)', () => {
  const base: AuditEntry = {
    id: 'a1', source: 'admin', actor: 'admin@hqs.ro', action: 'UPDATE_USER',
    entity: 'profile', entityId: 'u1', details: { role: 'AGENT' },
    redactedKeys: ['note'], createdAt: '2026-12-30T10:00:00Z',
  }

  it('guards formula triggers, quotes commas/quotes/newlines, BOM + CRLF', () => {
    const csv = auditEntriesToCsv([
      { ...base, actor: '=HYPERLINK("http://evil")' },
      { ...base, id: 'a2', actor: '  +2+2', entity: 'a,b"c\nd' },
      { ...base, id: 'a3', actor: '@SUM(A1:A9)' },
      { ...base, id: 'a4', actor: '\t=cmd' },
    ])
    expect(csv.startsWith('\uFEFFsource,id,created_at,actor')).toBe(true)
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`)
    expect(csv).toContain(`'  +2+2`)
    expect(csv).toContain(`"a,b""c\nd"`)
    expect(csv).toContain(`'@SUM(A1:A9)`)
    expect(csv).toContain(`'\t=cmd`)
    expect(csv.endsWith('\r\n')).toBe(true)
    // details JSON is a single quoted cell, redacted keys listed.
    expect(csv).toContain('"{""role"":""AGENT""}",note')
  })

  it('header-only for no entries', () => {
    expect(auditEntriesToCsv([])).toBe(
      '\uFEFFsource,id,created_at,actor,action,entity,entity_id,details_json,redacted_keys\r\n',
    )
  })
})

describe('coverage honesty', () => {
  it('known actions match the real writers / CHECK constraint', () => {
    expect(knownAuditActions('admin')).toContain('REVIEW_TRUST')
    expect(knownAuditActions('admin')).toContain('SET_LEAD_ROUTING')
    expect(knownAuditActions('admin')).toContain('ACCOUNT_DELETION_REQUESTED')
    // Phase 82: listing_reports audit trigger actions.
    expect(knownAuditActions('admin')).toContain('LISTING_REPORTED')
    expect(knownAuditActions('admin')).toContain('LISTING_MODERATION_ACTIONED')
    expect(knownAuditActions('admin')).toContain('DUPLICATE_MERGED')
    expect(knownAuditActions('admin')).toHaveLength(15)
    expect(knownAuditActions('document')).toEqual(
      ['VIEW', 'DOWNLOAD', 'VERIFY', 'REJECT', 'DELETE'],
    )
  })

  it('states the document writer gap and unlogged admin surfaces', () => {
    const gaps = AUDIT_COVERAGE_GAPS.join(' ')
    expect(gaps).toContain('document_audit_log nu are niciun scriitor')
    expect(gaps).toContain('virtual-tours')
    expect(gaps).toContain('best-effort')
  })

  it('detects missing-table errors per source only', () => {
    expect(isAuditTableMissingError('admin', {
      message: 'relation "public.admin_audit_log" does not exist',
    })).toBe(true)
    expect(isAuditTableMissingError('document', {
      message: "Could not find the table 'public.document_audit_log' in the schema cache",
    })).toBe(true)
    expect(isAuditTableMissingError('admin', { message: 'permission denied' })).toBe(false)
    expect(isAuditTableMissingError('admin', null)).toBe(false)
  })
})
