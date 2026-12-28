import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'
import { ServerListingIndex, ServerZoneIndex } from '@/components/seo/server-index'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getZonesServer } from '@/lib/zone-server'

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: {
    title: 'HQS Imobiliare | Proprietăți în București',
    description: 'Proprietăți de vânzare și închiriere în București, cu zone, prețuri orientative și instrumente pentru cumpărare, vânzare și închiriere.',
    url: '/',
    type: 'website',
  },
}

export default async function Home() {
  const [{ properties, isDemo }, zones] = await Promise.all([
    getPublishedPropertiesServer(12),
    getZonesServer(),
  ])
  return (
    <>
      <PlatformApp />
      <ServerListingIndex properties={properties} isDemo={isDemo} heading="Proprietăți recente în București" />
      <ServerZoneIndex zones={zones.zones} isDemo={zones.isDemo} />
    </>
  )
}
