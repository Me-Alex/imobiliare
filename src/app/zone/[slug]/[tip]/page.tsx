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
 * Programmatic zone+type landing (Phase 18). Indexable only with
 * n>=3 real published non-demo listings; below that an explicit
 * insufficient-data state with noindex (see programmatic-seo.ts).
 * Unknown zone/segment is a 404 — no thin page is invented for it.
 */
export const dynamic = 'force-dynamic'

interface ZoneTypeRouteProps {
  params: Promise<{ slug: string; tip: string }>
}

async function loadCombo(slug: string, tip: string): Promise<{
  combo: ZoneTypeCombo | null
  siblings: ZoneTypeCombo[]
}> {
  if (!zoneTypeSegment(tip)) return { combo: null, siblings: [] }
  const [{ zone }, catalogue] = await Promise.all([
    getZoneBySlugServer(slug),
    getPublishedPropertiesServer(500),
  ])
  if (!zone) return { combo: null, siblings: [] }
  const options = { catalogueIsDemo: catalogue.isDemo }
  const combo = evaluateZoneType(catalogue.properties, zone, tip, options)
  const siblings = zoneTypeCombosForZone(catalogue.properties, zone, options).filter(
    (c) => c.eligible && c.def.segment !== tip,
  )
  return { combo, siblings }
}

export async function generateMetadata({ params }: ZoneTypeRouteProps): Promise<Metadata> {
  const { slug, tip } = await params
  const { combo } = await loadCombo(slug, tip)
  if (!combo) {
    return { title: 'Zonă din București | HQS Imobiliare', robots: { index: false, follow: false } }
  }
  return zoneTypeMetadata(combo, 'ro')
}

export default async function ZoneTypeRoute({ params }: ZoneTypeRouteProps) {
  const { slug, tip } = await params
  const { combo, siblings } = await loadCombo(slug, tip)
  if (!combo) notFound()
  const structuredData = zoneTypeJsonLd(combo, 'ro')
  return (
    <>
      {structuredData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }}
        />
      )}
      <ZoneTypeLanding combo={combo} siblings={siblings} locale="ro" />
    </>
  )
}
