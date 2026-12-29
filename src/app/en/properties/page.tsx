import type { Metadata } from 'next'
import { EnFooter, EnHeader, EnListingIndex } from '@/components/en-chrome'
import { languageAlternates, t } from '@/lib/i18n'
import { getPublishedPropertiesServer } from '@/lib/property-server'

/**
 * English read-only catalog (Phase 9 slice 2), hreflang counterpart of
 * `/proprietati`. No search/filters here — those stay on the Romanian
 * catalog; this page says so instead of pretending parity.
 */
export const metadata: Metadata = {
  title: 'Properties in Bucharest | HQS Imobiliare',
  description:
    'Read-only English catalog of homes for sale and rent in Bucharest. Listing titles and descriptions are in Romanian, as published.',
  alternates: { canonical: '/en/properties', ...languageAlternates('/proprietati', '/en/properties') },
  openGraph: {
    title: 'Properties in Bucharest | HQS Imobiliare',
    description: 'Read-only English catalog of Bucharest listings.',
    url: '/en/properties',
    type: 'website',
    locale: 'en_GB',
  },
}

export default async function EnglishPropertiesPage() {
  const { properties, isDemo } = await getPublishedPropertiesServer(24)
  return (
    <div lang="en">
      <EnHeader path="/en/properties" />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
          {t('en', 'catalog.title')}
        </h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">{t('en', 'catalog.lead')}</p>
        <div className="mt-8">
          <EnListingIndex properties={properties} isDemo={isDemo} heading={t('en', 'catalog.title')} />
        </div>
      </main>
      <EnFooter />
    </div>
  )
}
