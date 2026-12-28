import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'
import { ServerListingIndex } from '@/components/seo/server-index'
import { getZoneBySlugServer } from '@/lib/zone-server'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { jsonLdScript, zoneJsonLd } from '@/lib/seo'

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
  const title = `${zone.name} — proprietăți și prețuri | HQS Imobiliare`
  const description = zone.description
    || `Proprietăți de vânzare și închiriere în ${zone.name}, București${zone.sector ? ` (${zone.sector})` : ''}.`
  return {
    title,
    description,
    alternates: { canonical: `/zone/${zone.slug}` },
    ...(isDemo ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title, description, url: `/zone/${zone.slug}`, type: 'website' },
  }
}

export default async function ZoneDetailRoute({ params }: ZoneRouteProps) {
  const { slug } = await params
  const [{ zone }, catalogue] = await Promise.all([
    getZoneBySlugServer(slug),
    getPublishedPropertiesServer(60),
  ])
  const inZone = zone
    ? catalogue.properties.filter((p) => p.zone.toLowerCase() === zone.name.toLowerCase()).slice(0, 12)
    : []
  const structuredData = zone ? zoneJsonLd(zone) : null
  return (
    <>
      {structuredData && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }} />
      )}
      <PlatformApp initialPage="zona" />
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
