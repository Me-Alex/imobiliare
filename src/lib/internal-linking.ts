import { GUIDES, guidePath, type GuideTopic } from './guides'
import type { Locale } from './i18n'
import { MIN_ZONE_TYPE_LISTINGS } from './programmatic-seo'
import {
  groupListingsByProject,
  MIN_PROJECT_SITEMAP_LISTINGS,
} from './projects'
import type { Property, Zone } from './types'
import { normalizeZoneName, transactionKind } from './zone-evidence'

/**
 * SEO on real inventory (Phase 95): internal linking + thin-page guards.
 *
 * Audit finding: zone+type pages (Phase 18) and project pages (Phase 31)
 * already had n>=3 floors for sitemap/index, but plain zone detail pages
 * were indexable and in the sitemap with ZERO real listings, and no
 * surface linked zones/projects/guides based on actual inventory.
 *
 * Rules:
 * - A zone page is indexable / sitemap-listed / internally linked only
 *   with at least MIN_ZONE_INDEX_LISTINGS real (published, non-demo,
 *   slug-deduped) listings. Below that it stays reachable for visitors
 *   with noindex, exactly like thin project pages.
 * - Project links only for qualifying groups (n>=3, Phase 31 floor).
 * - Guide links only where real inventory backs the topic (sale guides
 *   need real sale listings, the renting guide real rentals, the zones
 *   guide at least one qualifying zone). No invented content or stats:
 *   every link carries the real count behind it.
 * - A demo catalogue backs nothing: every list is empty.
 */

export const MIN_ZONE_INDEX_LISTINGS = MIN_ZONE_TYPE_LISTINGS

export interface InternalLinkingOptions {
  catalogueIsDemo?: boolean
}

function realPublished(properties: Property[], options: InternalLinkingOptions): Property[] {
  if (options.catalogueIsDemo) return []
  const seen = new Set<string>()
  const real: Property[] = []
  for (const property of properties) {
    if (property.isDemo || !property.slug) continue
    if ((property.status ?? '').trim().toUpperCase() !== 'PUBLISHED') continue
    if (seen.has(property.slug)) continue
    seen.add(property.slug)
    real.push(property)
  }
  return real
}

/** Real listing count per zone slug (deduped, published, non-demo). */
export function countRealListingsByZone(
  properties: Property[],
  zones: Zone[],
  options: InternalLinkingOptions = {},
): Map<string, number> {
  const counts = new Map<string, number>()
  const slugByZoneName = new Map(
    zones.filter((zone) => zone.slug).map((zone) => [normalizeZoneName(zone.name), zone.slug]),
  )
  for (const property of realPublished(properties, options)) {
    const slug = slugByZoneName.get(normalizeZoneName(property.zone ?? ''))
    if (!slug) continue
    counts.set(slug, (counts.get(slug) ?? 0) + 1)
  }
  return counts
}

export function zoneIndexable(
  zone: Pick<Zone, 'slug' | 'isDemo'>,
  realCount: number,
  options: InternalLinkingOptions = {},
): boolean {
  return (
    !options.catalogueIsDemo &&
    !zone.isDemo &&
    Boolean(zone.slug) &&
    realCount >= MIN_ZONE_INDEX_LISTINGS
  )
}

/** Zones thick enough for sitemap + internal links, with lastModified. */
export function qualifyingZones(
  properties: Property[],
  zones: Zone[],
  options: InternalLinkingOptions = {},
): Array<{ zone: Zone; realCount: number; lastModified: Date | null }> {
  const counts = countRealListingsByZone(properties, zones, options)
  const real = realPublished(properties, options)
  return zones
    .filter((zone) => zoneIndexable(zone, counts.get(zone.slug) ?? 0, options))
    .map((zone) => {
      const updated = real
        .filter((p) => normalizeZoneName(p.zone ?? '') === normalizeZoneName(zone.name))
        .map((p) => (p.updatedAt ? new Date(p.updatedAt) : null))
        .filter((date): date is Date => date !== null && !Number.isNaN(date.getTime()))
      return {
        zone,
        realCount: counts.get(zone.slug) ?? 0,
        lastModified: updated.length
          ? new Date(Math.max(...updated.map((date) => date.getTime())))
          : null,
      }
    })
    .sort(
      (a, b) =>
        b.realCount - a.realCount || a.zone.name.localeCompare(b.zone.name, 'ro-RO'),
    )
}

export interface InternalLink {
  label: string
  path: string
  /** Real listings backing this link (n=). */
  count: number
}

export interface InternalLinks {
  zoneLinks: InternalLink[]
  projectLinks: InternalLink[]
  guideLinks: InternalLink[]
}

const GUIDE_BACKING: Record<GuideTopic, 'sale' | 'rent' | 'zone' | 'any'> = {
  buying: 'sale',
  costs: 'sale',
  zones: 'zone',
  renting: 'rent',
  selling: 'any',
}

/**
 * Inventory-backed internal links for a hub/zone/guide surface.
 * `excludeZoneSlug` drops the zone the visitor is already on.
 */
export function buildInternalLinks(input: {
  properties: Property[]
  zones: Zone[]
  locale: Locale
  catalogueIsDemo?: boolean
  excludeZoneSlug?: string
  limit?: number
}): InternalLinks {
  const options = { catalogueIsDemo: input.catalogueIsDemo }
  const limit = Math.max(0, input.limit ?? 8)
  const real = realPublished(input.properties, options)
  const qualifying = qualifyingZones(input.properties, input.zones, options)

  const zoneLinks = qualifying
    .filter(({ zone }) => zone.slug !== input.excludeZoneSlug)
    .slice(0, limit)
    .map(({ zone, realCount }) => ({
      label: zone.name,
      path: input.locale === 'en' ? `/en/zones/${zone.slug}` : `/zone/${zone.slug}`,
      count: realCount,
    }))

  const projectLinks = groupListingsByProject(input.properties, options)
    .filter((group) => group.listingCount >= MIN_PROJECT_SITEMAP_LISTINGS)
    .slice(0, limit)
    .map((group) => ({
      label: group.name,
      path: `/proiecte/${group.slug}`,
      count: group.listingCount,
    }))

  const saleCount = real.filter((p) => transactionKind(p.transaction) === 'sale').length
  const rentCount = real.filter((p) => transactionKind(p.transaction) === 'rent').length
  const backingCount = (topic: GuideTopic): number => {
    switch (GUIDE_BACKING[topic]) {
      case 'sale':
        return saleCount
      case 'rent':
        return rentCount
      case 'zone':
        return qualifying.reduce((sum, entry) => sum + entry.realCount, 0)
      case 'any':
        return real.length
    }
  }
  const guideLinks = GUIDES.filter(
    (guide) => backingCount(guide.topic) >= MIN_ZONE_INDEX_LISTINGS,
  ).map((guide) => ({
    label: guide.content[input.locale].title,
    path: guidePath(guide, input.locale),
    count: backingCount(guide.topic),
  }))

  return { zoneLinks, projectLinks, guideLinks }
}
