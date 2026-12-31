import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DELETION_CONFIRMATION_PHRASE,
  EXPORT_EXCLUSIONS,
  EXPORT_SECTIONS,
  buildExportManifest,
  isMissingSchemaError,
  isSecretFieldName,
  sanitizeExportRows,
  validateDeletionRequest,
  type ExportSectionResult,
} from '@/lib/data-export'

const allOk: ExportSectionResult[] = EXPORT_SECTIONS.map((section) => ({
  key: section.key,
  status: 'ok',
  count: 1,
}))

describe('export manifest', () => {
  it('is complete only when every section is ok', () => {
    const manifest = buildExportManifest(allOk, '2026-12-31T00:00:00.000Z')
    expect(manifest.complete).toBe(true)
    expect(manifest.sections).toHaveLength(EXPORT_SECTIONS.length)
    expect(manifest.exclusions).toEqual(EXPORT_EXCLUSIONS)
  })

  it('marks a missing section unavailable, never ok-empty', () => {
    const manifest = buildExportManifest(allOk.slice(1), '2026-12-31T00:00:00.000Z')
    expect(manifest.complete).toBe(false)
    const profile = manifest.sections.find((section) => section.key === 'profile')
    expect(profile?.status).toBe('unavailable')
    expect(profile?.note).toBeTruthy()
  })

  it('partial and unavailable sections make the export incomplete', () => {
    const results = allOk.map((result) =>
      result.key === 'apiKeys'
        ? { ...result, status: 'unavailable' as const, count: 0, note: 'migrare' }
        : result,
    )
    expect(buildExportManifest(results, 'x').complete).toBe(false)
  })

  it('states scope per section and exclusions for other people and secrets', () => {
    for (const section of EXPORT_SECTIONS) expect(section.scope.length).toBeGreaterThan(10)
    const text = EXPORT_EXCLUSIONS.join(' ')
    expect(text).toMatch(/altor persoane/)
    expect(text).toMatch(/Secrete/)
    expect(text).toMatch(/localStorage/)
  })
})

describe('sanitization', () => {
  it('strips secret-shaped fields recursively but keeps key_prefix metadata', () => {
    const rows = sanitizeExportRows([
      {
        id: '1',
        key_prefix: 'hqs_ab12',
        key_hash: 'deadbeef',
        signing_secret: 's3cret',
        share_token_hash: 'abc',
        storage_path: 'users/1/doc.pdf',
        checksum: 'ff00',
        nested: { password: 'x', api_key: 'y', label: 'ok' },
        list: [{ token: 't', value: 2 }],
      },
    ])
    const json = JSON.stringify(rows)
    for (const leaked of ['deadbeef', 's3cret', 'users/1/doc.pdf', 'ff00', '"password"', '"api_key"']) {
      expect(json).not.toContain(leaked)
    }
    expect(json).toContain('hqs_ab12')
    expect(json).toContain('"label":"ok"')
    expect(json).toContain('"value":2')
  })

  it('classifies field names', () => {
    expect(isSecretFieldName('key_hash')).toBe(true)
    expect(isSecretFieldName('webhook_secret')).toBe(true)
    expect(isSecretFieldName('key_prefix')).toBe(false)
    expect(isSecretFieldName('title')).toBe(false)
  })
})

describe('missing schema detection', () => {
  it('recognizes pre-migration errors', () => {
    expect(isMissingSchemaError({ code: '42P01' })).toBe(true)
    expect(isMissingSchemaError({ code: 'PGRST205' })).toBe(true)
    expect(isMissingSchemaError({ message: 'relation "x" does not exist' })).toBe(true)
    expect(isMissingSchemaError({ code: '23505', message: 'duplicate key' })).toBe(false)
    expect(isMissingSchemaError(null)).toBe(false)
  })
})

describe('deletion request validation', () => {
  it('requires the exact confirmation phrase (diacritic/case tolerant)', () => {
    expect(validateDeletionRequest({ confirmation: DELETION_CONFIRMATION_PHRASE, reason: '' }).ok).toBe(true)
    expect(validateDeletionRequest({ confirmation: 'sterge contul', reason: null }).ok).toBe(true)
    expect(validateDeletionRequest({ confirmation: 'șterge', reason: null }).ok).toBe(false)
    expect(validateDeletionRequest({ confirmation: undefined, reason: null }).ok).toBe(false)
  })

  it('bounds the optional reason', () => {
    expect(validateDeletionRequest({ confirmation: DELETION_CONFIRMATION_PHRASE, reason: '  motiv  ' })).toEqual({
      ok: true,
      reason: 'motiv',
    })
    expect(
      validateDeletionRequest({ confirmation: DELETION_CONFIRMATION_PHRASE, reason: 'x'.repeat(1001) }).ok,
    ).toBe(false)
    expect(validateDeletionRequest({ confirmation: DELETION_CONFIRMATION_PHRASE, reason: 42 }).ok).toBe(false)
  })
})

describe('route scoping guards (source-level)', () => {
  const exportRoute = readFileSync(
    path.join(process.cwd(), 'src/app/api/account/data-export/route.ts'),
    'utf8',
  )
  const deletionRoute = readFileSync(
    path.join(process.cwd(), 'src/app/api/account/deletion-request/route.ts'),
    'utf8',
  )

  it('export requires auth, rate-limits per account and never uses service role', () => {
    expect(exportRoute).toContain('requireAuthenticatedAccount')
    expect(exportRoute).toContain('identity: account.userId')
    expect(exportRoute).not.toMatch(/service_role|SERVICE_ROLE|createServiceClient/)
    expect(deletionRoute).not.toMatch(/service_role|SERVICE_ROLE|createServiceClient/)
  })

  it('export scopes messages/offers/viewings to the user and selects no secrets', () => {
    expect(exportRoute).toContain("'sender_id'")
    expect(exportRoute).toContain("'created_by'")
    expect(exportRoute).toContain("'client_id'")
    expect(exportRoute).not.toMatch(/key_hash|signing_secret|share_token_hash|storage_path|client_email|client_name/)
  })

  it('deletion route records a request and deletes nothing', () => {
    expect(deletionRoute).toContain("status: 'PENDING'")
    expect(deletionRoute).toContain('deleted: false')
    expect(deletionRoute).not.toMatch(/\.delete\(|deleteUser|auth\.admin/)
    expect(deletionRoute).toContain('migration_pending')
  })
})
