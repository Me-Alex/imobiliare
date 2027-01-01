import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  duplicateMergeErrorMapping,
  duplicateMergeSummaryLines,
  isDuplicateMergeSchemaMissingError,
  parseDuplicateMergeResult,
  planGalleryUnion,
  validateDuplicateMergeRequest,
} from './duplicate-merge'
import { validateMigrationQueue } from './migration-queue'

const CANONICAL = '11111111-1111-4111-8111-111111111111'
const DUPLICATE = '22222222-2222-4222-8222-222222222222'

describe('duplicate merge request validation (Phase 117)', () => {
  it('defaults to dry-run and needs no reason for preview', () => {
    const result = validateDuplicateMergeRequest({ canonicalId: CANONICAL, duplicateId: DUPLICATE })
    expect(result).toEqual({
      ok: true,
      request: { canonicalId: CANONICAL, duplicateId: DUPLICATE, reason: '', dryRun: true },
    })
  })

  it('execution requires a real reason and distinct listings', () => {
    expect(validateDuplicateMergeRequest({
      canonicalId: CANONICAL, duplicateId: DUPLICATE, dryRun: false, reason: 'scurt',
    }).ok).toBe(false)
    expect(validateDuplicateMergeRequest({
      canonicalId: CANONICAL, duplicateId: CANONICAL, dryRun: true,
    }).ok).toBe(false)
    expect(validateDuplicateMergeRequest({
      canonicalId: 'not-a-uuid', duplicateId: DUPLICATE,
    }).ok).toBe(false)
    expect(validateDuplicateMergeRequest({
      canonicalId: CANONICAL, duplicateId: DUPLICATE, dryRun: false,
      reason: 'același apartament publicat de două ori',
    }).ok).toBe(true)
  })
})

describe('duplicate merge result + summary', () => {
  it('parses counts defensively and states what stays behind', () => {
    const result = parseDuplicateMergeResult({
      dryRun: true, alreadyMerged: false, canonicalId: CANONICAL, duplicateId: DUPLICATE,
      duplicatePreviousStatus: 'PUBLISHED',
      counts: { favoritesMoved: 3, favoritesDeduped: 1, leadsMoved: 2, viewingsMoved: 4, offersMoved: 1, photosAdded: 2, coverFilled: true, dealRoomsLeft: 1, reportsLeft: 0, junk: 'x' },
    })
    expect(result?.counts.favoritesMoved).toBe(3)
    const lines = duplicateMergeSummaryLines(result!)
    expect(lines.join(' ')).toContain('arhivat')
    expect(lines.join(' ')).toContain('nu șters definitiv')
    expect(lines.join(' ')).toContain('dosare de tranzacție')
    expect(parseDuplicateMergeResult(null)).toBeNull()
    expect(parseDuplicateMergeResult({ counts: {} })).toBeNull()
  })

  it('already-merged is the idempotent no-op message', () => {
    const result = parseDuplicateMergeResult({
      dryRun: false, alreadyMerged: true, canonicalId: CANONICAL, duplicateId: DUPLICATE, counts: {},
    })!
    expect(duplicateMergeSummaryLines(result)[0]).toContain('idempotentă')
  })
})

describe('gallery union plan', () => {
  it('appends only new canonical identities, keeps order, fills cover only when missing', () => {
    const plan = planGalleryUnion(
      { cover_image_url: 'https://x.supabase.co/storage/v1/object/public/listing-photos/a.jpg',
        gallery_urls: ['https://x.supabase.co/storage/v1/object/public/listing-photos/a.jpg'],
        gallery_blur_urls: ['data:image/jpeg;base64,AAA'] },
      { cover_image_url: 'https://x.supabase.co/storage/v1/object/public/listing-photos/b.jpg',
        gallery_urls: [
          'https://x.supabase.co/storage/v1/render/image/public/listing-photos/a.jpg?width=800',
          'https://x.supabase.co/storage/v1/object/public/listing-photos/b.jpg',
          'https://x.supabase.co/storage/v1/object/public/listing-photos/b.jpg',
        ],
        gallery_blur_urls: [null, 'data:image/jpeg;base64,BBB', null] },
    )
    expect(plan.photosAdded).toBe(1)
    expect(plan.galleryUrls).toHaveLength(2)
    expect(plan.galleryBlurUrls).toEqual(['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'])
    expect(plan.coverFilled).toBe(false)
    const fill = planGalleryUnion(
      { cover_image_url: null, gallery_urls: [] },
      { cover_image_url: 'https://example.com/c.jpg', gallery_urls: [] },
    )
    expect(fill.coverFilled).toBe(true)
  })
})

describe('duplicate merge errors + migration guards', () => {
  it('maps RPC refusals and detects pre-migration state', () => {
    expect(duplicateMergeErrorMapping('canonical_already_merged')?.status).toBe(409)
    expect(duplicateMergeErrorMapping('not_admin')?.status).toBe(403)
    expect(duplicateMergeErrorMapping('something else')).toBeNull()
    expect(isDuplicateMergeSchemaMissingError({ message: 'function merge_duplicate_property does not exist' })).toBe(true)
    expect(isDuplicateMergeSchemaMissingError({ message: 'permission denied' })).toBe(false)
  })

  it('migration archives instead of deleting the listing and locks grants', () => {
    const sql = readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20270101090000_duplicate_merge.sql'), 'utf8')
    expect(sql).toContain("status = 'ARCHIVED'")
    expect(sql).toContain('merged_into_id')
    expect(sql).toContain('DUPLICATE_MERGED')
    expect(sql).toContain('is_admin_user()')
    expect(sql).toContain('revoke all on function public.merge_duplicate_property(uuid, uuid, text, boolean)')
    expect(sql).not.toMatch(/delete\s+from\s+public\.properties/i)
    // The one DELETE (per-user favorite dedupe) lives inside the RPC
    // body; the queue validator must not call it top-level destructive.
    const problems = validateMigrationQueue([
      { name: '20270101090000_duplicate_merge.sql', content: sql },
    ])
    expect(problems.some((p) => p.includes('destructive'))).toBe(false)
  })

  it('route is admin-gated before the RPC and defaults to dry-run', () => {
    const route = readFileSync(
      path.join(process.cwd(), 'src/app/api/admin/duplicate-merge/route.ts'), 'utf8')
    expect(route.indexOf('requireAdmin(request)')).toBeGreaterThan(-1)
    expect(route.indexOf('requireAdmin(request)')).toBeLessThan(route.indexOf("rpc('merge_duplicate_property'"))
    expect(route).toContain('migration_pending')
  })
})
