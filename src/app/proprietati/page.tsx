import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'
import { ServerListingIndex } from '@/components/seo/server-index'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { itemListJsonLd, jsonLdScript } from '@/lib/seo'
import { languageAlternates } from '@/lib/i18n'

export const metadata: Metadata = {
  title: 'Proprietăți de vânzare și închiriat în București | HQS Imobiliare',
  description: 'Descoperă apartamente, case și spații atent prezentate în București. Compară prețuri, explorează tururi virtuale și programează o vizionare online.',
  alternates: { canonical: '/proprietati', ...languageAlternates('/proprietati', '/en/properties') },
  openGraph: { title: 'Proprietăți în București | HQS Imobiliare', description: 'Anunțuri imobiliare cu date de piață, tururi virtuale și programări online.', url: '/proprietati', type: 'website' },
}

export default async function PropertiesIndexPage() {
  const { properties, isDemo } = await getPublishedPropertiesServer(24)
  const structuredData = itemListJsonLd(
    'Proprietăți în București', '/proprietati',
    isDemo ? [] : properties.filter((p) => !p.isDemo).map((p) => ({ name: p.title, path: `/proprietati/${p.slug}` })),
  )
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }} />
      <PlatformApp initialPage="proprietati" />
      <ServerListingIndex properties={properties} isDemo={isDemo} heading="Anunțuri publicate în București" />
    </>
  )
}
