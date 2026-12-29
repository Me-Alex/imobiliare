import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PropertyRouteLoader } from './property-route-loader'
import { getPropertyBySlugServer } from '@/lib/property-server'
import { propertyShareMetadata } from '@/lib/share-cards'
import { jsonLdScript, propertyJsonLd } from '@/lib/seo'
import { languageAlternates } from '@/lib/i18n'

interface PropertyRouteProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: PropertyRouteProps): Promise<Metadata> {
  const { slug } = await params
  const property = await getPropertyBySlugServer(slug)

  if (!property) {
    return {
      title: 'Proprietate indisponibilă | HQS Imobiliare',
      robots: { index: false, follow: false },
    }
  }

  return {
    ...propertyShareMetadata(property),
    alternates: {
      canonical: `/proprietati/${slug}`,
      ...languageAlternates(`/proprietati/${slug}`, `/en/properties/${slug}`),
    },
  }
}

export default async function PropertyRoute({ params }: PropertyRouteProps) {
  const { slug } = await params
  const property = await getPropertyBySlugServer(slug)
  if (!property) notFound()

  const structuredData = propertyJsonLd(property)
  return (
    <>
      {structuredData && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }} />
      )}
      <PropertyRouteLoader property={property} />
    </>
  )
}
