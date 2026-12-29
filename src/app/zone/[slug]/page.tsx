import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'
import { ServerListingIndex } from '@/components/seo/server-index'
import { ZoneTypeLinks } from '@/components/seo/zone-type-landing'
import { zoneTypeCombosForZone } from '@/lib/programmatic-seo'
import { getZoneBySlugServer } from '@/lib/zone-server'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { jsonLdScript, zoneJsonLd } from '@/lib/seo'
import { zoneShareMetadata } from '@/lib/share-cards'

interface ZoneRouteProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: ZoneRouteProps): Promise<Metadata> {
  const { slug } = await params
  const { zone, isDemo } = await getZoneBySlugServer(slug)
  if (!zone) {
    return {
      title: 'Zonă din București | HQS Imobiliare',
      description: 'Date orientative despre zonă și proprietățile disponibile.',
      alternates: { canonical: `/zone/${slug}` },
    }
  }
  return zoneShareMetadata(zone, isDemo)
}

export default async function ZoneDetailRoute({ params }: ZoneRouteProps) {
  const { slug } = await params
  const [{ zone }, catalogue] = await Promise.all([
    getZoneBySlugServer(slug),
    getPublishedPropertiesServer(500),
  ])
  const inZone = zone
    ? catalogue.properties.filter((p) => p.zone.toLowerCase() === zone.name.toLowerCase()).slice(0, 12)
    : []
  const structuredData = zone ? zoneJsonLd(zone) : null
  // Phase 18: internal links only to qualifying zone+type combos.
  const typeCombos = zone
    ? zoneTypeCombosForZone(catalogue.properties, zone, { catalogueIsDemo: catalogue.isDemo })
    : []
  return (
    <>
      {structuredData && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }} />
      )}
      <PlatformApp initialPage="zona" />
      {zone && (
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <ZoneTypeLinks combos={typeCombos} locale="ro" zoneName={zone.name} />
        </div>
      )}
      {zone && (
        <ServerListingIndex
          properties={inZone}
          isDemo={catalogue.isDemo}
          heading={`Proprietăți în ${zone.name}`}
        />
      )}
    </>
  )
}
