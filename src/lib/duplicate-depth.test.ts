import { describe, expect, it } from 'vitest'
import { scoreDuplicatePair, type DataQualityProperty } from './data-quality'
import {
  blurFingerprintsFromStored,
  buildMergeSuggestion,
  canonicalPhotoIdentity,
  comparePhotoFingerprints,
  duplicateClusters,
  fnv1a64Hex,
  photoFingerprint,
  photoFingerprintCoverage,
  type DuplicateDepthProperty,
} from './duplicate-depth'

const row = (patch: Partial<DuplicateDepthProperty>): DuplicateDepthProperty => ({
  id: 'p1',
  title: 'Apartament 2 camere Floreasca luminos',
  slug: 'apartament-floreasca-1',
  description: 'Descriere reală, suficient de lungă pentru un anunț obișnuit.',
  status: 'PUBLISHED',
  price: 150000,
  currency: 'EUR',
  type: 'APARTMENT',
  transaction_type: 'VANZARE',
  area_sqm: 60,
  rooms: 2,
  floor: 3,
  address: 'Strada Aviatorilor 10',
  city: 'București',
  zone: 'Floreasca',
  lat: 44.46,
  lng: 26.1,
  cover_image_url: 'https://cdn.example.ro/a.jpg',
  gallery_urls: ['https://cdn.example.ro/a.jpg', 'https://cdn.example.ro/b.jpg'],
  owner_id: 'owner-1',
  agent_id: 'agent-1',
  published_at: '2026-12-01T10:00:00Z',
  created_at: '2026-11-30T10:00:00Z',
  updated_at: '2026-12-20T10:00:00Z',
  ...patch,
})

const BLUR_A = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwH/2Q=='
const BLUR_B = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'

describe('fnv1a64Hex', () => {
  it('is deterministic, 16 hex chars, and input-sensitive', () => {
    expect(fnv1a64Hex('aceeași intrare')).toBe(fnv1a64Hex('aceeași intrare'))
    expect(fnv1a64Hex('aceeași intrare')).toMatch(/^[0-9a-f]{16}$/)
    expect(fnv1a64Hex('a')).not.toBe(fnv1a64Hex('b'))
    expect(fnv1a64Hex('')).toBe('cbf29ce484222325')
  })
})

describe('canonicalPhotoIdentity', () => {
  it('unifies Supabase Storage public/render/signed variants of one object', () => {
    const publicUrl = 'https://xyz.supabase.co/storage/v1/object/public/listing-photos/u1/p1/a.jpg'
    const renderUrl = 'https://xyz.supabase.co/storage/v1/render/image/public/listing-photos/u1/p1/a.jpg?width=800'
    const signedUrl = 'https://xyz.supabase.co/storage/v1/object/sign/listing-photos/u1/p1/a.jpg?token=secret'
    expect(canonicalPhotoIdentity(publicUrl)).toBe('storage://listing-photos/u1/p1/a.jpg')
    expect(canonicalPhotoIdentity(renderUrl)).toBe(canonicalPhotoIdentity(publicUrl))
    expect(canonicalPhotoIdentity(signedUrl)).toBe(canonicalPhotoIdentity(publicUrl))
  })

  it('strips query, preserves path case, rejects data/placeholder', () => {
    expect(canonicalPhotoIdentity('https://CDN.example.ro/A.jpg?w=800')).toBe(
      'https://cdn.example.ro/A.jpg',
    )
    expect(canonicalPhotoIdentity('https://cdn.example.ro/a.jpg')).not.toBe(
      canonicalPhotoIdentity('https://cdn.example.ro/A.jpg'),
    )
    expect(canonicalPhotoIdentity('data:image/png;base64,xyz')).toBeNull()
    expect(canonicalPhotoIdentity('/property-placeholder.svg')).toBeNull()
    expect(canonicalPhotoIdentity('  ')).toBeNull()
  })
})

describe('photoFingerprint / comparePhotoFingerprints', () => {
  it('identical gallery in different order has identical fingerprint', () => {
    const a = photoFingerprint(row({}))
    const b = photoFingerprint(
      row({
        id: 'p2',
        cover_image_url: 'https://cdn.example.ro/b.jpg',
        gallery_urls: ['https://cdn.example.ro/b.jpg?w=400', 'https://cdn.example.ro/a.jpg'],
      }),
    )
    expect(a.photoCount).toBe(2)
    expect(a.galleryFingerprint).toBe(b.galleryFingerprint)
    const comparison = comparePhotoFingerprints(row({}), row({ id: 'p2', gallery_urls: ['https://cdn.example.ro/b.jpg', 'https://cdn.example.ro/a.jpg'] }))
    expect(comparison.identicalGallerySet).toBe(true)
    expect(comparison.basis).toBe('identical-gallery')
    expect(comparison.summary).toContain('n=2')
  })

  it('no photos on one side is insufficient, never a match', () => {
    const comparison = comparePhotoFingerprints(
      row({}),
      row({ id: 'p2', cover_image_url: null, gallery_urls: [] }),
    )
    expect(comparison.basis).toBe('insufficient')
    expect(comparison.identityJaccard).toBeNull()
    expect(comparison.summary).toContain('insuficiente')
  })

  it('exact blur match is detected even when URLs differ; summary stays honest', () => {
    const blur = blurFingerprintsFromStored([BLUR_A, BLUR_B])
    expect(blur).toHaveLength(2)
    const comparison = comparePhotoFingerprints(
      row({ gallery_blur_fingerprints: blur }),
      row({
        id: 'p2',
        cover_image_url: 'https://alt.example.ro/x.jpg',
        gallery_urls: ['https://alt.example.ro/x.jpg', 'https://alt.example.ro/y.jpg'],
        gallery_blur_fingerprints: blur,
      }),
    )
    expect(comparison.sharedIdentities).toBe(0)
    expect(comparison.sharedBlurFingerprints).toBe(2)
    expect(comparison.identicalBlurSet).toBe(true)
    expect(comparison.basis).toBe('identical-blur-set')
  })

  it('blurFingerprintsFromStored drops invalid entries and reports absence', () => {
    expect(blurFingerprintsFromStored(null)).toBeNull()
    expect(blurFingerprintsFromStored(['not-a-blur', null, 42])).toBeNull()
    const mixed = blurFingerprintsFromStored([BLUR_A, 'junk'])
    expect(mixed?.[0]).toMatch(/^[0-9a-f]{16}$/)
    expect(mixed?.[1]).toBeNull()
  })

  it('coverage counts identity/blur/insufficient with n=', () => {
    const blur = blurFingerprintsFromStored([BLUR_A])
    const coverage = photoFingerprintCoverage([
      row({ gallery_blur_fingerprints: blur }),
      row({ id: 'p2' }),
      row({ id: 'p3', cover_image_url: null, gallery_urls: [] }),
    ])
    expect(coverage).toEqual({
      scanned: 3,
      withPhotoIdentity: 2,
      withBlurFingerprint: 1,
      insufficient: 1,
    })
  })
})

describe('scoreDuplicatePair photo depth', () => {
  it('storage variants of the same object now earn photo points', () => {
    const { signals } = scoreDuplicatePair(
      row({
        address: null, lat: null, lng: null, price: 1, area_sqm: 10, title: 'Unu',
        cover_image_url: 'https://xyz.supabase.co/storage/v1/object/public/listing-photos/u/a.jpg',
        gallery_urls: ['https://xyz.supabase.co/storage/v1/object/public/listing-photos/u/a.jpg'],
      }),
      row({
        id: 'p2', address: null, lat: null, lng: null, price: 2, area_sqm: 99, title: 'Doi',
        cover_image_url: 'https://xyz.supabase.co/storage/v1/render/image/public/listing-photos/u/a.jpg?width=800',
        gallery_urls: [],
      }),
    )
    expect(signals.map((signal) => signal.id)).toContain('photos')
  })

  it('exact blur fingerprint is its own transparent signal', () => {
    const blur = blurFingerprintsFromStored([BLUR_A, BLUR_B])
    const { signals } = scoreDuplicatePair(
      row({ gallery_blur_fingerprints: blur }),
      row({ id: 'p2', gallery_blur_fingerprints: blur }),
    )
    const blurSignal = signals.find((signal) => signal.id === 'blur-fingerprint')
    expect(blurSignal?.points).toBe(20)
    expect(blurSignal?.detail).toContain('Nu este hash perceptual')
  })
})

describe('duplicateClusters', () => {
  const pair = (aId: string, bId: string, score: number) => ({
    key: [aId, bId].sort().join('::'),
    aId,
    bId,
    score,
    band: 'strong' as const,
    signals: [],
    fingerprint: 'f',
    demoSuspected: false,
  })

  it('groups 3+ copies, ignores isolated pairs', () => {
    const clusters = duplicateClusters([
      pair('a', 'b', 90),
      pair('b', 'c', 80),
      pair('x', 'y', 70),
    ])
    expect(clusters).toHaveLength(1)
    expect(clusters[0]?.memberIds.sort()).toEqual(['a', 'b', 'c'])
    expect(clusters[0]?.maxScore).toBe(90)
    expect(duplicateClusters([])).toEqual([])
  })
})

describe('buildMergeSuggestion', () => {
  it('suggests the stronger keeper with reasons and a field plan, never auto', () => {
    const keeper = row({ cadastral_number: '123-C1', description: 'x'.repeat(300) })
    const other = row({
      id: 'p2',
      slug: 'clone',
      status: 'DRAFT',
      agent_id: null,
      price: 149000,
      floor: null,
      address: null,
      created_at: '2026-12-15T10:00:00Z',
      gallery_urls: [
        'https://cdn.example.ro/a.jpg',
        'https://cdn.example.ro/b.jpg',
        'https://cdn.example.ro/c.jpg',
      ],
    })
    const suggestion = buildMergeSuggestion(keeper, other, {
      trustPercentA: 100,
      trustPercentB: 0,
    })
    expect(suggestion.autoMerge).toBe(false)
    expect(suggestion.suggestedKeeperId).toBe('p1')
    expect(suggestion.otherId).toBe('p2')
    expect(suggestion.reasons.join(' ')).toContain('publicat')
    const byField = Object.fromEntries(
      suggestion.fieldPlan.map((item) => [item.field, item.action]),
    )
    expect(byField.price).toBe('conflict')
    expect(byField.floor).toBe('keep')
    expect(byField.address).toBe('keep')
    expect(byField.photos).toBe('fill-from-other')
    expect(suggestion.steps.join(' ')).toContain('nu o mută automat')
    expect(suggestion.steps.join(' ')).toContain('Nu șterge')
  })

  it('fill-from-other when keeper lacks a field; both-missing stated', () => {
    const keeper = row({ floor: null, cadastral_number: null })
    const other = row({
      id: 'p2', status: 'DRAFT', agent_id: null, floor: 5,
      cadastral_number: null, created_at: '2026-12-15T10:00:00Z',
      cover_image_url: null, gallery_urls: [],
    })
    const suggestion = buildMergeSuggestion(keeper, other, {
      trustPercentA: 100,
      trustPercentB: 0,
    })
    expect(suggestion.suggestedKeeperId).toBe('p1')
    const byField = Object.fromEntries(
      suggestion.fieldPlan.map((item) => [item.field, item.action]),
    )
    expect(byField.floor).toBe('fill-from-other')
    expect(byField.cadastral).toBe('both-missing')
  })

  it('tie yields no recommendation and no field plan', () => {
    const a = row({})
    const b = row({ id: 'p2', slug: 'clone' })
    const suggestion = buildMergeSuggestion(a, b, {
      trustPercentA: 50,
      trustPercentB: 50,
    })
    // Same created_at/photos/trust/status -> equal keeper score.
    expect(suggestion.keeperScoreA).toBe(suggestion.keeperScoreB)
    expect(suggestion.suggestedKeeperId).toBeNull()
    expect(suggestion.fieldPlan).toEqual([])
    expect(suggestion.reasons.join(' ')).toContain('insuficiente')
    expect(suggestion.autoMerge).toBe(false)
  })
})

// Type-level guard: DuplicateDepthProperty stays assignable to the
// Phase 17 row shape used across the admin scan.
const _assignable: DataQualityProperty = row({})
void _assignable
