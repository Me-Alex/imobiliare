import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'
import { ServerListingIndex, ServerZoneIndex } from '@/components/seo/server-index'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getZonesServer } from '@/lib/zone-server'
import { homeShareMetadata } from '@/lib/share-cards'
import { languageAlternates } from '@/lib/i18n'

export const metadata: Metadata = {
  ...homeShareMetadata(),
  alternates: { canonical: '/', ...languageAlternates('/', '/en') },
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
