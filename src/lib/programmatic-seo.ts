import type { Metadata } from 'next'
import type { Property, Zone } from './types'
import { itemListJsonLd } from './seo'
import { languageAlternates } from './i18n'
import { median, normalizeZoneName, transactionKind } from './zone-evidence'

/**
 * Programmatic SEO eligibility (Phase 18): zone + property-type landing
 * pages (`/zone/[slug]/[tip]`, EN `/en/zones/[slug]/[type]`).
 *
 * Honesty rules, same as seo.ts / zone-evidence.ts:
 * - A combo is indexable only with >= MIN_ZONE_TYPE_LISTINGS real
 *   (published, non-demo, slug-deduped) listings. Below that the route
 *   renders an explicit insufficient-data state with noindex and is
 *   kept out of the sitemap and out of internal-link lists — never
 *   padded with invented copy, orientative figures or demo listings.
 * - Demo listings are excluded from every count/median and reported
 *   separately (`demoExcluded`) so the state can say why n is small.
 * - Medians are computed from the combo's real listings only, sale and
 *   rent never mixed, and hidden below the same sample floor; the
 *   sample size (n=) is always carried alongside for display.
 * - Unknown property types get no segment and therefore no page;
 *   unknown segments are not routes at all (404 at the route layer).
 */

export const MIN_ZONE_TYPE_LISTINGS = 3

export interface ZoneTypeSegment {
  /** Canonical URL segment, shared by the RO and EN routes. */
  segment: string
  roPlural: string
  enPlural: string
  /** Normalized `Property.type` values that map to this segment. */
  aliases: readonly string[]
}

/**
 * Canonical segments for the PROPERTY_TYPES vocabulary (constants.ts)
 * plus the English/legacy type values seen in Supabase/D1 rows
 * (property-details.ts labels). Anything outside this table is
 * deliberately unmapped: no segment, no landing page.
 */
export const ZONE_TYPE_SEGMENTS: readonly ZoneTypeSegment[] = [
  { segment: 'apartamente', roPlural: 'Apartamente', enPlural: 'Apartments', aliases: ['apartament', 'apartment'] },
  { segment: 'garsoniere', roPlural: 'Garsoniere', enPlural: 'Studio flats', aliases: ['garsoniera'] },
  { segment: 'apartamente-noi', roPlural: 'Apartamente noi', enPlural: 'New-build apartments', aliases: ['apartament nou', 'new apartment'] },
  { segment: 'studiouri', roPlural: 'Studiouri', enPlural: 'Studios', aliases: ['studio'] },
  { segment: 'case', roPlural: 'Case', enPlural: 'Houses', aliases: ['casa', 'house'] },
  { segment: 'vile', roPlural: 'Vile', enPlural: 'Villas', aliases: ['vila', 'villa'] },
  { segment: 'terenuri', roPlural: 'Terenuri', enPlural: 'Land plots', aliases: ['teren', 'land'] },
  {
    segment: 'spatii-comerciale',
    roPlural: 'Spații comerciale',
    enPlural: 'Commercial spaces',
    aliases: ['spatiu comercial', 'comercial', 'commercial'],
  },
  { segment: 'birouri', roPlural: 'Birouri', enPlural: 'Offices', aliases: ['birou', 'office'] },
  { segment: 'depozite', roPlural: 'Depozite', enPlural: 'Warehouses', aliases: ['depozit', 'warehouse'] },
  { segment: 'pensiuni', roPlural: 'Pensiuni', enPlural: 'Guesthouses', aliases: ['pensiune', 'guesthouse'] },
]

const SEGMENT_BY_ALIAS = new Map<string, ZoneTypeSegment>(
  ZONE_TYPE_SEGMENTS.flatMap((def) => def.aliases.map((alias) => [alias, def] as const)),
)
const SEGMENT_BY_SEGMENT = new Map(ZONE_TYPE_SEGMENTS.map((def) => [def.segment, def]))

/** Canonical segment for a raw `Property.type`, or null when unmapped. */
export function zoneTypeSegmentForType(type: string | null | undefined): ZoneTypeSegment | null {
  if (!type) return null
  const normalized = normalizeZoneName(type).replace(/[_-]+/g, ' ')
  return SEGMENT_BY_ALIAS.get(normalized) ?? null
}

/** Segment definition for a URL segment, or null (route should 404). */
export function zoneTypeSegment(segment: string | null | undefined): ZoneTypeSegment | null {
  if (!segment) return null
  return SEGMENT_BY_SEGMENT.get(segment.trim().toLowerCase()) ?? null
}

export function zoneTypePath(zoneSlug: string, segment: string): string {
  return `/zone/${zoneSlug}/${segment}`
}

export function enZoneTypePath(zoneSlug: string, segment: string): string {
  return `/en/zones/${zoneSlug}/${segment}`
}

export type ZoneTypeIneligibility = 'insufficient-listings' | 'demo-zone' | 'unknown-segment'

export interface ZoneTypeCombo {
  zone: Zone
  def: ZoneTypeSegment
  /** Real listings only: published, non-demo, deduped by slug. */
  listings: Property[]
  realCount: number
  /** Matching listings excluded because they are demo (counted, shown). */
  demoExcluded: number
  /** Matching real listings excluded because not PUBLISHED. */
  unpublishedExcluded: number
  saleCount: number
  rentCount: number
  /** Sale listings usable for €/m² (EUR, price > 0, area > 0). */
  saleSample: number
  medianSalePricePerSqm: number | null
  medianSalePrice: number | null
  rentSample: number
  medianRent: number | null
  eligible: boolean
  ineligibility: ZoneTypeIneligibility | null
  /** Newest record updatedAt among real listings (sitemap lastModified). */
  lastModified: Date | null
}

export interface ZoneTypeOptions {
  /**
   * True when the whole catalogue being served is the demo catalogue;
   * every listing then counts as demo even if a row lost its flag.
   */
  catalogueIsDemo?: boolean
}

function isPublished(property: Property): boolean {
  return (property.status ?? '').trim().toUpperCase() === 'PUBLISHED'
}

/**
 * Evaluate one zone+type combo against the loaded catalogue.
 * Returns null only for an unknown segment (not a route).
 */
export function evaluateZoneType(
  properties: Property[],
  zone: Zone,
  segment: string,
  options: ZoneTypeOptions = {},
): ZoneTypeCombo | null {
  const def = zoneTypeSegment(segment)
  if (!def) return null

  const zoneKey = normalizeZoneName(zone.name)
  const matching = properties.filter(
    (p) =>
      normalizeZoneName(p.zone ?? '') === zoneKey &&
      zoneTypeSegmentForType(p.type)?.segment === def.segment,
  )

  let demoExcluded = 0
  let unpublishedExcluded = 0
  const seenSlugs = new Set<string>()
  const listings: Property[] = []
  for (const property of matching) {
    if (options.catalogueIsDemo || property.isDemo) {
      demoExcluded += 1
      continue
    }
    if (!isPublished(property) || !property.slug) {
      unpublishedExcluded += 1
      continue
    }
    // Duplicate rows for one slug must not inflate n past the floor.
    if (seenSlugs.has(property.slug)) continue
    seenSlugs.add(property.slug)
    listings.push(property)
  }

  const sale = listings.filter((p) => transactionKind(p.transaction) === 'sale')
  const rent = listings.filter((p) => transactionKind(p.transaction) === 'rent')
  const saleSampleListings = sale.filter(
    (p) => p.currency === 'EUR' && p.price > 0 && p.areaSqm > 0,
  )
  const rentSampleListings = rent.filter((p) => p.currency === 'EUR' && p.price > 0)
  const enoughSale = saleSampleListings.length >= MIN_ZONE_TYPE_LISTINGS
  const enoughRent = rentSampleListings.length >= MIN_ZONE_TYPE_LISTINGS

  const updatedTimes = listings
    .map((p) => new Date(p.updatedAt).getTime())
    .filter((t) => Number.isFinite(t))

  const demoZone = Boolean(zone.isDemo)
  const eligible = !demoZone && listings.length >= MIN_ZONE_TYPE_LISTINGS

  return {
    zone,
    def,
    listings,
    realCount: listings.length,
    demoExcluded,
    unpublishedExcluded,
    saleCount: sale.length,
    rentCount: rent.length,
    saleSample: saleSampleListings.length,
    medianSalePricePerSqm: enoughSale
      ? median(saleSampleListings.map((p) => p.price / p.areaSqm))
      : null,
    medianSalePrice: enoughSale ? median(saleSampleListings.map((p) => p.price)) : null,
    rentSample: rentSampleListings.length,
    medianRent: enoughRent ? median(rentSampleListings.map((p) => p.price)) : null,
    eligible,
    ineligibility: eligible ? null : demoZone ? 'demo-zone' : 'insufficient-listings',
    lastModified: updatedTimes.length ? new Date(Math.max(...updatedTimes)) : null,
  }
}

/** All combos for one zone (every segment), eligible or not. */
export function zoneTypeCombosForZone(
  properties: Property[],
  zone: Zone,
  options: ZoneTypeOptions = {},
): ZoneTypeCombo[] {
  return ZONE_TYPE_SEGMENTS.map(
    (def) => evaluateZoneType(properties, zone, def.segment, options) as ZoneTypeCombo,
  )
}

/**
 * Indexable combos across all zones — the only ones allowed into the
 * sitemap and internal-link lists. Sorted by zone, then real count.
 */
export function qualifyingZoneTypeCombos(
  properties: Property[],
  zones: Zone[],
  options: ZoneTypeOptions = {},
): ZoneTypeCombo[] {
  return zones
    .filter((zone) => !zone.isDemo && zone.slug)
    .flatMap((zone) => zoneTypeCombosForZone(properties, zone, options))
    .filter((combo) => combo.eligible)
    .sort(
      (a, b) =>
        a.zone.name.localeCompare(b.zone.name, 'ro-RO') ||
        b.realCount - a.realCount ||
        a.def.segment.localeCompare(b.def.segment),
    )
}

/** Sitemap paths for a qualifying combo (RO + EN), record lastModified. */
export function zoneTypeSitemapPaths(combo: ZoneTypeCombo): {
  ro: string
  en: string
  lastModified?: Date
} {
  return {
    ro: zoneTypePath(combo.zone.slug, combo.def.segment),
    en: enZoneTypePath(combo.zone.slug, combo.def.segment),
    ...(combo.lastModified ? { lastModified: combo.lastModified } : {}),
  }
}

/**
 * ItemList JSON-LD for an eligible combo, real listings only.
 * Null when ineligible — structured data must not dress up a thin page.
 */
export function zoneTypeJsonLd(
  combo: ZoneTypeCombo,
  locale: 'ro' | 'en',
  base?: string,
): object | null {
  if (!combo.eligible) return null
  const name =
    locale === 'en'
      ? `${combo.def.enPlural} in ${combo.zone.name}, Bucharest`
      : `${combo.def.roPlural} în ${combo.zone.name}, București`
  const path =
    locale === 'en'
      ? enZoneTypePath(combo.zone.slug, combo.def.segment)
      : zoneTypePath(combo.zone.slug, combo.def.segment)
  const itemPrefix = locale === 'en' ? '/en/properties' : '/proprietati'
  return itemListJsonLd(
    name,
    path,
    combo.listings.map((p) => ({ name: p.title, path: `${itemPrefix}/${p.slug}` })),
    base,
  )
}

/**
 * Route metadata: self-canonical + hreflang pair always; indexable only
 * when eligible, otherwise noindex (follow, so the zone link still
 * counts). Description states computed figures with n=, or the
 * insufficient state plainly — never orientative zone figures.
 */
export function zoneTypeMetadata(combo: ZoneTypeCombo, locale: 'ro' | 'en'): Metadata {
  const roPath = zoneTypePath(combo.zone.slug, combo.def.segment)
  const enPath = enZoneTypePath(combo.zone.slug, combo.def.segment)
  const canonical = locale === 'en' ? enPath : roPath

  const medianPart =
    combo.medianSalePricePerSqm !== null
      ? locale === 'en'
        ? ` Median sale price ${Math.round(combo.medianSalePricePerSqm).toLocaleString('en-GB')} €/m² (n=${combo.saleSample}).`
        : ` Mediană vânzări ${Math.round(combo.medianSalePricePerSqm).toLocaleString('ro-RO')} €/m² (n=${combo.saleSample}).`
      : ''

  const title =
    locale === 'en'
      ? `${combo.def.enPlural} in ${combo.zone.name}, Bucharest | HQS Imobiliare`
      : `${combo.def.roPlural} în ${combo.zone.name}, București | HQS Imobiliare`
  const description = combo.eligible
    ? locale === 'en'
      ? `${combo.realCount} real published listings (${combo.saleCount} sale · ${combo.rentCount} rent) in ${combo.zone.name}.${medianPart}`
      : `${combo.realCount} anunțuri reale publicate (${combo.saleCount} vânzare · ${combo.rentCount} închiriere) în ${combo.zone.name}.${medianPart}`
    : locale === 'en'
      ? `Not enough real published listings yet in ${combo.zone.name} for this category (n=${combo.realCount}, minimum ${MIN_ZONE_TYPE_LISTINGS}).`
      : `Încă nu sunt suficiente anunțuri reale publicate în ${combo.zone.name} pentru această categorie (n=${combo.realCount}, minim ${MIN_ZONE_TYPE_LISTINGS}).`

  return {
    title,
    description,
    alternates: { canonical, ...languageAlternates(roPath, enPath) },
    ...(combo.eligible ? {} : { robots: { index: false, follow: true } }),
    openGraph: {
      title,
      description,
      url: canonical,
      type: 'website',
      siteName: 'HQS Imobiliare',
      locale: locale === 'en' ? 'en_GB' : 'ro_RO',
    },
  }
}
