import { median, MIN_MEDIAN_SAMPLE, normalizeZoneName, transactionKind } from './zone-evidence'

/**
 * New-buildings / residential projects (Phase 31).
 *
 * Inventory finding: before this phase the platform had NO building,
 * project or developer field anywhere (Supabase `properties`, Prisma
 * `Property`, the public `Property` shape) — only `yearBuilt`. A project
 * page therefore cannot be derived from existing data, and guessing one
 * from titles/descriptions/addresses would invent projects. Instead the
 * publisher may now *declare* `projectName` / `buildingName` /
 * `developerName` (opt-in trust fields, migration
 * 20261230010000_project_developer_fields.sql, 15th in the apply queue),
 * and this module groups real published listings by that declared name.
 *
 * Honesty rules:
 * - Demo listings never form or join a group and never enter a figure.
 * - No declared project name → no group. Nothing is inferred from the
 *   title, description, address or year built.
 * - Developer/building are shown only as declared, with counts; when
 *   listings in one group declare different developers, all are listed
 *   with their n= instead of silently picking one.
 * - Medians need n>=3 usable listings (EUR, price>0; €/m² also area>0)
 *   and sale/rent are never mixed; below the floor the figure is null
 *   and the UI shows an explicit insufficient-sample state.
 */

/** Explicit row shape this module reads (never another row's typeof). */
export interface ProjectListingRow {
  id: string
  slug: string
  title: string
  transaction: string
  price: number
  currency: string
  areaSqm: number
  rooms: number
  zone: string
  city: string
  yearBuilt: number | null
  status?: string
  isDemo?: boolean
  /** Declared by the publisher (Phase 31); absent/null = not declared. */
  projectName?: string | null
  buildingName?: string | null
  developerName?: string | null
  updatedAt?: string
}

export interface ProjectLabelCount {
  label: string
  count: number
}

export interface ProjectPriceStats {
  /** Usable listings behind the figures (EUR, price > 0). */
  sample: number
  /** Null below the n>=3 floor — insufficient sample, never a guess. */
  medianPrice: number | null
  /** Listings usable for €/m² (sample with area > 0). */
  pricePerSqmSample: number
  medianPricePerSqm: number | null
  priceMin: number | null
  priceMax: number | null
}

export interface ProjectGroup {
  slug: string
  /** Most frequent declared spelling of the project name. */
  name: string
  city: string
  zones: ProjectLabelCount[]
  /** Declared developers with counts; empty = none declared. */
  developers: ProjectLabelCount[]
  /** Listings that declare any developer (denominator for the above). */
  developerDeclaredCount: number
  /** Declared buildings/phases within the project, with counts. */
  buildings: ProjectLabelCount[]
  listings: ProjectListingRow[]
  listingCount: number
  saleCount: number
  rentCount: number
  /** Declared year-built range over listings that publish one. */
  yearBuilt: { min: number; max: number; sample: number } | null
  saleStats: ProjectPriceStats
  rentStats: ProjectPriceStats
  /** Newest listing update in the group, for sitemap lastModified. */
  lastModified: Date | null
}

/** Sitemap/SEO floor: thinner project pages stay reachable, unlisted. */
export const MIN_PROJECT_SITEMAP_LISTINGS = 3

export function normalizeProjectName(value: string): string {
  return normalizeZoneName(value)
}

export function projectSlug(name: string): string {
  return normalizeProjectName(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function declared(value: string | null | undefined): string | null {
  const trimmed = value?.trim().replace(/\s+/g, ' ')
  return trimmed ? trimmed : null
}

function labelCounts(values: (string | null)[]): ProjectLabelCount[] {
  const byKey = new Map<string, ProjectLabelCount>()
  for (const value of values) {
    if (!value) continue
    const key = normalizeProjectName(value)
    const existing = byKey.get(key)
    if (existing) existing.count += 1
    else byKey.set(key, { label: value, count: 1 })
  }
  return [...byKey.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ro-RO'),
  )
}

function mostFrequent(values: string[]): string {
  return labelCounts(values)[0]?.label ?? ''
}

function priceStats(listings: ProjectListingRow[]): ProjectPriceStats {
  const usable = listings.filter(
    (listing) => listing.currency === 'EUR' && listing.price > 0,
  )
  const perSqm = usable
    .filter((listing) => listing.areaSqm > 0)
    .map((listing) => listing.price / listing.areaSqm)
  const prices = usable.map((listing) => listing.price)
  const enough = usable.length >= MIN_MEDIAN_SAMPLE
  const enoughPerSqm = perSqm.length >= MIN_MEDIAN_SAMPLE
  return {
    sample: usable.length,
    medianPrice: enough ? median(prices) : null,
    pricePerSqmSample: perSqm.length,
    medianPricePerSqm: enoughPerSqm ? median(perSqm) : null,
    priceMin: enough ? Math.min(...prices) : null,
    priceMax: enough ? Math.max(...prices) : null,
  }
}

export interface GroupProjectsOptions {
  /** Whole catalogue is demo → no groups at all (labelled absence). */
  catalogueIsDemo?: boolean
}

/**
 * Group real published listings by declared project name (+ city, so two
 * same-named projects in different cities never merge). Deterministic:
 * groups sorted by listing count desc, then name.
 */
export function groupListingsByProject(
  rows: ProjectListingRow[],
  options: GroupProjectsOptions = {},
): ProjectGroup[] {
  if (options.catalogueIsDemo) return []
  const byKey = new Map<string, ProjectListingRow[]>()
  for (const row of rows) {
    if (row.isDemo) continue
    if (row.status && row.status !== 'PUBLISHED') continue
    const projectName = declared(row.projectName)
    if (!projectName) continue
    const key = `${normalizeProjectName(projectName)}|${normalizeProjectName(row.city ?? '')}`
    const group = byKey.get(key)
    if (group) group.push(row)
    else byKey.set(key, [row])
  }

  const groups: ProjectGroup[] = [...byKey.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, listings]) => {
      const sorted = [...listings].sort(
        (a, b) => a.price - b.price || a.title.localeCompare(b.title, 'ro-RO'),
      )
      const name = mostFrequent(sorted.map((l) => declared(l.projectName) ?? ''))
      const city = mostFrequent(sorted.map((l) => l.city ?? ''))
      const years = sorted
        .map((l) => l.yearBuilt)
        .filter((year): year is number => typeof year === 'number' && year > 0)
      const updated = sorted
        .map((l) => (l.updatedAt ? new Date(l.updatedAt) : null))
        .filter((date): date is Date => date !== null && !Number.isNaN(date.getTime()))
      const sale = sorted.filter((l) => transactionKind(l.transaction) === 'sale')
      const rent = sorted.filter((l) => transactionKind(l.transaction) === 'rent')
      return {
        slug: projectSlug(name),
        name,
        city,
        zones: labelCounts(sorted.map((l) => declared(l.zone))),
        developers: labelCounts(sorted.map((l) => declared(l.developerName))),
        developerDeclaredCount: sorted.filter((l) => declared(l.developerName)).length,
        buildings: labelCounts(sorted.map((l) => declared(l.buildingName))),
        listings: sorted,
        listingCount: sorted.length,
        saleCount: sale.length,
        rentCount: rent.length,
        yearBuilt: years.length
          ? { min: Math.min(...years), max: Math.max(...years), sample: years.length }
          : null,
        saleStats: priceStats(sale),
        rentStats: priceStats(rent),
        lastModified: updated.length
          ? new Date(Math.max(...updated.map((date) => date.getTime())))
          : null,
      }
    })
    .filter((group) => group.slug.length > 0)

  // Slug collisions (same project name, different cities): disambiguate
  // with the city, then a deterministic numeric suffix.
  const seen = new Map<string, number>()
  for (const group of groups) {
    const base = group.slug
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    if (count === 0) continue
    const withCity = `${base}-${projectSlug(group.city)}`
    group.slug = seen.has(withCity) ? `${withCity}-${count + 1}` : withCity
    seen.set(group.slug, 1)
  }

  return groups.sort(
    (a, b) => b.listingCount - a.listingCount || a.name.localeCompare(b.name, 'ro-RO'),
  )
}

export function findProjectGroup(
  rows: ProjectListingRow[],
  slug: string,
  options: GroupProjectsOptions = {},
): ProjectGroup | null {
  return groupListingsByProject(rows, options).find((group) => group.slug === slug) ?? null
}

/** Project paths thick enough for the sitemap (n>=3 real listings). */
export function qualifyingProjectPaths(
  groups: ProjectGroup[],
): { path: string; lastModified?: Date }[] {
  return groups
    .filter((group) => group.listingCount >= MIN_PROJECT_SITEMAP_LISTINGS)
    .map((group) => ({
      path: `/proiecte/${group.slug}`,
      ...(group.lastModified ? { lastModified: group.lastModified } : {}),
    }))
}
