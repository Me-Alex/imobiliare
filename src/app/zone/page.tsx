import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'
import { ServerZoneIndex } from '@/components/seo/server-index'
import { getZonesServer } from '@/lib/zone-server'
import { itemListJsonLd, jsonLdScript } from '@/lib/seo'
import { languageAlternates } from '@/lib/i18n'

export const metadata: Metadata = {
  title: 'Zone și cartiere din București | Ghid imobiliar HQS',
  description: 'Compară cartierele din București după prețuri, transport, școli, facilități și profilul locuirii.',
  alternates: { canonical: '/zone', ...languageAlternates('/zone', '/en/zones') },
  openGraph: { title: 'Ghidul cartierelor din București', description: 'Date locale pentru alegerea zonei potrivite.', url: '/zone', type: 'website' },
}

export default async function ZonesRoute() {
  const { zones, isDemo } = await getZonesServer()
  const structuredData = isDemo ? null : itemListJsonLd(
    'Zone din București', '/zone',
    zones.filter((z) => !z.isDemo).map((z) => ({ name: z.name, path: `/zone/${z.slug}` })),
  )
  return (
    <>
      {structuredData && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }} />
      )}
      <PlatformApp initialPage="zone" />
      <ServerZoneIndex zones={zones} isDemo={isDemo} />
    </>
  )
}
