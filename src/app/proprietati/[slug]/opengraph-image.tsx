import { getPropertyBySlugServer } from '@/lib/property-server'
import { shareCardImage } from '@/lib/og-card'
import { OG_IMAGE_SIZE, propertyShareCard, unavailableShareCard } from '@/lib/share-cards'

export const runtime = 'nodejs'
export const alt = 'Proprietate în București — HQS Imobiliare'
export const size = OG_IMAGE_SIZE
export const contentType = 'image/png'

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const property = await getPropertyBySlugServer(slug)
  return shareCardImage(property ? propertyShareCard(property) : unavailableShareCard('property'))
}
