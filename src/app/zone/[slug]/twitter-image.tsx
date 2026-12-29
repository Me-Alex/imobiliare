import { getZoneBySlugServer } from '@/lib/zone-server'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { computeZoneEvidence } from '@/lib/zone-evidence'
import { shareCardImage } from '@/lib/og-card'
import { OG_IMAGE_SIZE, unavailableShareCard, zoneShareCard } from '@/lib/share-cards'

export const runtime = 'nodejs'
export const alt = 'Zonă din București — HQS Imobiliare'
export const size = OG_IMAGE_SIZE
export const contentType = 'image/png'

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const [{ zone, isDemo }, catalogue] = await Promise.all([
    getZoneBySlugServer(slug),
    getPublishedPropertiesServer(200),
  ])
  if (!zone) return shareCardImage(unavailableShareCard('zone'))
  const evidence = computeZoneEvidence(catalogue.properties, zone.name)
  return shareCardImage(zoneShareCard(zone, evidence, isDemo || catalogue.isDemo))
}
