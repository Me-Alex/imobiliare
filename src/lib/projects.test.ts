import { describe, expect, it } from 'vitest'
import {
  findProjectGroup,
  groupListingsByProject,
  projectSlug,
  qualifyingProjectPaths,
  type ProjectListingRow,
} from './projects'
import {
  declaredTrustSummaryLines,
  hasDeclaredTrustFields,
  isTrustSchemaMissingError,
  trustFieldsFromSupabaseRow,
  trustFieldsToSupabaseRow,
  validateTrustFields,
} from './trust-fields'
import { deriveTrustChecklist } from './listing-trust'
import type { Property } from './types'

function row(overrides: Partial<ProjectListingRow>): ProjectListingRow {
  return {
    id: 'id-1',
    slug: 'anunt-1',
    title: 'Apartament 2 camere',
    transaction: 'SALE',
    price: 100_000,
    currency: 'EUR',
    areaSqm: 50,
    rooms: 2,
    zone: 'Militari',
    city: 'București',
    yearBuilt: null,
    status: 'PUBLISHED',
    ...overrides,
  }
}

describe('groupListingsByProject', () => {
  it('groups by declared project name, folding case and diacritics', () => {
    const groups = groupListingsByProject([
      row({ id: 'a', slug: 'a', projectName: 'Ansamblul Verde' }),
      row({ id: 'b', slug: 'b', projectName: 'ansamblul verde' }),
      row({ id: 'c', slug: 'c', projectName: 'Alt Proiect' }),
    ])
    expect(groups).toHaveLength(2)
    expect(groups[0]?.name).toBe('Ansamblul Verde')
    expect(groups[0]?.listingCount).toBe(2)
    expect(groups[0]?.slug).toBe('ansamblul-verde')
  })

  it('never infers a project from title/description-shaped data or year built', () => {
    const groups = groupListingsByProject([
      row({ title: 'Apartament în Ansamblul Verde, complex rezidențial nou', yearBuilt: 2025 }),
      row({ id: 'b', slug: 'b', projectName: '   ' }),
      row({ id: 'c', slug: 'c', developerName: 'Dezvoltator SRL' }),
    ])
    expect(groups).toEqual([])
  })

  it('excludes demo listings, unpublished listings and a demo catalogue', () => {
    const rows = [
      row({ id: 'a', slug: 'a', projectName: 'Verde', isDemo: true }),
      row({ id: 'b', slug: 'b', projectName: 'Verde', status: 'DRAFT' }),
      row({ id: 'c', slug: 'c', projectName: 'Verde' }),
    ]
    const groups = groupListingsByProject(rows)
    expect(groups).toHaveLength(1)
    expect(groups[0]?.listings.map((l) => l.id)).toEqual(['c'])
    expect(groupListingsByProject(rows, { catalogueIsDemo: true })).toEqual([])
  })

  it('keeps same-named projects in different cities apart with distinct slugs', () => {
    const groups = groupListingsByProject([
      row({ id: 'a', slug: 'a', projectName: 'Verde', city: 'București' }),
      row({ id: 'b', slug: 'b', projectName: 'Verde', city: 'Cluj-Napoca' }),
    ])
    expect(groups).toHaveLength(2)
    expect(new Set(groups.map((g) => g.slug)).size).toBe(2)
    expect(groups.map((g) => g.slug)).toContain('verde')
    expect(groups.map((g) => g.slug)).toContain('verde-cluj-napoca')
  })

  it('shows every declared developer with counts instead of picking one', () => {
    const [group] = groupListingsByProject([
      row({ id: 'a', slug: 'a', projectName: 'Verde', developerName: 'Alpha SRL', buildingName: 'Corp A' }),
      row({ id: 'b', slug: 'b', projectName: 'Verde', developerName: 'Alpha SRL', buildingName: 'Corp B' }),
      row({ id: 'c', slug: 'c', projectName: 'Verde', developerName: 'Beta SRL' }),
      row({ id: 'd', slug: 'd', projectName: 'Verde' }),
    ])
    expect(group?.developers).toEqual([
      { label: 'Alpha SRL', count: 2 },
      { label: 'Beta SRL', count: 1 },
    ])
    expect(group?.developerDeclaredCount).toBe(3)
    expect(group?.buildings).toEqual([
      { label: 'Corp A', count: 1 },
      { label: 'Corp B', count: 1 },
    ])
  })

  it('withholds medians below n=3 and never mixes sale with rent or RON', () => {
    const [thin] = groupListingsByProject([
      row({ id: 'a', slug: 'a', projectName: 'Verde', price: 100_000 }),
      row({ id: 'b', slug: 'b', projectName: 'Verde', price: 120_000 }),
      row({ id: 'c', slug: 'c', projectName: 'Verde', transaction: 'RENT', price: 700 }),
      row({ id: 'd', slug: 'd', projectName: 'Verde', price: 500_000, currency: 'RON' }),
    ])
    expect(thin?.saleCount).toBe(3)
    expect(thin?.saleStats.sample).toBe(2)
    expect(thin?.saleStats.medianPrice).toBeNull()
    expect(thin?.rentStats.sample).toBe(1)
    expect(thin?.rentStats.medianPrice).toBeNull()
  })

  it('computes median price and €/m² at n>=3 with samples attached', () => {
    const [group] = groupListingsByProject([
      row({ id: 'a', slug: 'a', projectName: 'Verde', price: 100_000, areaSqm: 50, yearBuilt: 2023 }),
      row({ id: 'b', slug: 'b', projectName: 'Verde', price: 120_000, areaSqm: 60, yearBuilt: 2024 }),
      row({ id: 'c', slug: 'c', projectName: 'Verde', price: 140_000, areaSqm: 70 }),
    ])
    expect(group?.saleStats.medianPrice).toBe(120_000)
    expect(group?.saleStats.medianPricePerSqm).toBe(2000)
    expect(group?.saleStats.pricePerSqmSample).toBe(3)
    expect(group?.saleStats.priceMin).toBe(100_000)
    expect(group?.saleStats.priceMax).toBe(140_000)
    expect(group?.yearBuilt).toEqual({ min: 2023, max: 2024, sample: 2 })
  })

  it('finds a group by slug and returns null for undeclared names', () => {
    const rows = [row({ projectName: 'Ansamblul Verde' })]
    expect(findProjectGroup(rows, 'ansamblul-verde')?.name).toBe('Ansamblul Verde')
    expect(findProjectGroup(rows, 'proiect-inventat')).toBeNull()
  })

  it('only n>=3 groups qualify for the sitemap', () => {
    const groups = groupListingsByProject([
      row({ id: 'a', slug: 'a', projectName: 'Mare', updatedAt: '2026-12-01T00:00:00Z' }),
      row({ id: 'b', slug: 'b', projectName: 'Mare' }),
      row({ id: 'c', slug: 'c', projectName: 'Mare', updatedAt: '2026-12-20T00:00:00Z' }),
      row({ id: 'd', slug: 'd', projectName: 'Mic' }),
    ])
    const paths = qualifyingProjectPaths(groups)
    expect(paths).toHaveLength(1)
    expect(paths[0]?.path).toBe('/proiecte/mare')
    expect(paths[0]?.lastModified?.toISOString()).toBe('2026-12-20T00:00:00.000Z')
  })

  it('slugifies Romanian names deterministically', () => {
    expect(projectSlug('Ansamblul Ștefan cel Mare!')).toBe('ansamblul-stefan-cel-mare')
    expect(projectSlug('  ')).toBe('')
  })
})

describe('project trust fields (Phase 31)', () => {
  it('validates declared names, trims and collapses whitespace', () => {
    const result = validateTrustFields({
      projectName: '  Ansamblul   Verde ',
      buildingName: 'Corp B',
      developerName: 'Alpha SRL',
    })
    expect(result.ok).toBe(true)
    expect(result.value.projectName).toBe('Ansamblul Verde')
    expect(result.value.buildingName).toBe('Corp B')
    expect(result.value.developerName).toBe('Alpha SRL')
  })

  it('rejects a building without a project and overlong names', () => {
    expect(validateTrustFields({ buildingName: 'Corp B' }).ok).toBe(false)
    expect(validateTrustFields({ projectName: 'x'.repeat(121) }).ok).toBe(false)
    expect(validateTrustFields({ developerName: 'x'.repeat(121) }).ok).toBe(false)
    // Developer alone is a legitimate opt-in declaration.
    expect(validateTrustFields({ developerName: 'Alpha SRL' }).ok).toBe(true)
    // Empty stays empty: honest absence, no invented project.
    const empty = validateTrustFields({})
    expect(empty.ok).toBe(true)
    expect(empty.value.projectName).toBeNull()
  })

  it('round-trips through the Supabase row shape', () => {
    const { value } = validateTrustFields({
      projectName: 'Verde',
      buildingName: 'Corp A',
      developerName: 'Alpha SRL',
    })
    const rowShape = trustFieldsToSupabaseRow(value)
    expect(rowShape.project_name).toBe('Verde')
    expect(rowShape.building_name).toBe('Corp A')
    expect(rowShape.developer_name).toBe('Alpha SRL')
    const back = trustFieldsFromSupabaseRow({ ...rowShape, trust_verification_status: 'UNVERIFIED' })
    expect(back.projectName).toBe('Verde')
    expect(back.developerName).toBe('Alpha SRL')
    expect(hasDeclaredTrustFields(value)).toBe(true)
    expect(declaredTrustSummaryLines(value)).toContain('Proiect declarat: Verde · clădirea Corp A')
    expect(declaredTrustSummaryLines(value)).toContain('Dezvoltator declarat: Alpha SRL')
  })

  it('detects the pre-migration missing-column error for grace fallback', () => {
    expect(isTrustSchemaMissingError({
      code: '42703',
      message: 'column properties.project_name does not exist',
    })).toBe(true)
  })

  it('listing checklist shows declared project, honest absence, demo label', () => {
    const base = {
      id: 'p1', title: 'Apartament', slug: 'apartament', description: '', type: 'APARTMENT',
      transaction: 'SALE', price: 100_000, currency: 'EUR', areaSqm: 50, rooms: 2,
      bathrooms: 1, floor: 1, yearBuilt: 2024, address: 'Str. X', zone: 'Militari',
      sector: null, city: 'București', lat: null, lng: null, status: 'PUBLISHED',
      featured: false, coverUrl: null, galleryUrls: '[]', pricePerSqm: 2000,
      createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
    } satisfies Property
    const declared = deriveTrustChecklist({
      ...base, projectName: 'Verde', buildingName: 'Corp A', developerName: 'Alpha SRL',
    }).find((item) => item.key === 'proiect')
    expect(declared?.status).toBe('declarat')
    expect(declared?.detail).toContain('Verde')
    expect(declared?.detail).toContain('Alpha SRL')

    const absent = deriveTrustChecklist(base).find((item) => item.key === 'proiect')
    expect(absent?.status).toBe('necompletat')
    expect(absent?.detail).toContain('nu declară un proiect')

    const demo = deriveTrustChecklist({ ...base, isDemo: true })
      .find((item) => item.key === 'proiect')
    expect(demo?.status).toBe('demo')
  })
})
