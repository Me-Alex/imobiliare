import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ZoneTypeLanding } from '@/components/seo/zone-type-landing'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getZoneBySlugServer } from '@/lib/zone-server'
import {
  evaluateZoneType,
  zoneTypeCombosForZone,
  zoneTypeJsonLd,
  zoneTypeMetadata,
  zoneTypeSegment,
  type ZoneTypeCombo,
} from '@/lib/programmatic-seo'
import { jsonLdScript } from '@/lib/seo'

/**
 * English mirror of /zone/[slug]/[tip] (Phase 18), hreflang-paired.
 * Same eligibility: indexable only with n>=3 real published non-demo
 * listings, otherwise an insufficient-data state with noindex.
 * Listing titles stay Romanian, labelled by EnListingIndex.
 */
export const dynamic = 'force-dynamic'

interface EnZoneTypeRouteProps {
  params: Promise<{ slug: string; type: string }>
}

async function loadCombo(slug: string, type: string): Promise<{
  combo: ZoneTypeCombo | null
  siblings: ZoneTypeCombo[]
}> {
  if (!zoneTypeSegment(type)) return { combo: null, siblings: [] }
  const [{ zone }, catalogue] = await Promise.all([
    getZoneBySlugServer(slug),
    getPublishedPropertiesServer(500),
  ])
  if (!zone) return { combo: null, siblings: [] }
  const options = { catalogueIsDemo: catalogue.isDemo }
  const combo = evaluateZoneType(catalogue.properties, zone, type, options)
  const siblings = zoneTypeCombosForZone(catalogue.properties, zone, options).filter(
    (c) => c.eligible && c.def.segment !== type,
  )
  return { combo, siblings }
}

export async function generateMetadata({ params }: EnZoneTypeRouteProps): Promise<Metadata> {
  const { slug, type } = await params
  const { combo } = await loadCombo(slug, type)
  if (!combo) {
    return { title: 'Bucharest zone | HQS Imobiliare', robots: { index: false, follow: false } }
  }
  return zoneTypeMetadata(combo, 'en')
}

export default async function EnglishZoneTypePage({ params }: EnZoneTypeRouteProps) {
  const { slug, type } = await params
  const { combo, siblings } = await loadCombo(slug, type)
  if (!combo) notFound()
  const structuredData = zoneTypeJsonLd(combo, 'en')
  return (
    <>
      {structuredData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }}
        />
      )}
      <ZoneTypeLanding combo={combo} siblings={siblings} locale="en" />
    </>
  )
}
