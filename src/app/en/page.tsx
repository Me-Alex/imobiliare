import type { Metadata } from 'next'
import Link from 'next/link'
import { EnFooter, EnHeader, EnListingIndex } from '@/components/en-chrome'
import { languageAlternates, t } from '@/lib/i18n'
import { getPublishedPropertiesServer } from '@/lib/property-server'

/**
 * English public landing (Phase 9 slice 2). Read-only chrome in English;
 * listing content stays Romanian and is labelled. Romanian routes are
 * unchanged; this page is the hreflang counterpart of `/`.
 */
export const metadata: Metadata = {
  title: 'Property in Bucharest | HQS Imobiliare',
  description:
    'Homes for sale and rent in Bucharest with transparency checks, zone price context, and unknown costs marked explicitly.',
  alternates: { canonical: '/en', ...languageAlternates('/', '/en') },
  openGraph: {
    title: 'Property in Bucharest | HQS Imobiliare',
    description: 'Read-only English catalog of Bucharest listings, with listing content in Romanian as published.',
    url: '/en',
    type: 'website',
    locale: 'en_GB',
  },
}

export default async function EnglishHomePage() {
  const { properties, isDemo } = await getPublishedPropertiesServer(12)
  const pillars = [
    { title: t('en', 'home.howTrustTitle'), text: t('en', 'home.howTrustText') },
    { title: t('en', 'home.howPriceTitle'), text: t('en', 'home.howPriceText') },
    { title: t('en', 'home.howCostsTitle'), text: t('en', 'home.howCostsText') },
  ]
  return (
    <div lang="en">
      <EnHeader path="/en" />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
          {t('en', 'home.eyebrow')}
        </p>
        <h1 className="mt-2 max-w-3xl font-display text-3xl font-medium tracking-tight sm:text-4xl">
          {t('en', 'home.title')}
        </h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">{t('en', 'home.lead')}</p>
        <Link
          href="/en/properties"
          className="mt-6 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          {t('en', 'home.browseCatalog')}
        </Link>

        <h2 className="mt-14 font-display text-2xl font-medium tracking-tight">
          {t('en', 'home.howItWorks')}
        </h2>
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          {pillars.map((pillar) => (
            <div key={pillar.title} className="rounded-lg border border-border bg-card p-6">
              <h3 className="mb-3 font-display text-lg font-medium">{pillar.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{pillar.text}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-14 font-display text-2xl font-medium tracking-tight">
          {t('en', 'home.recentListings')}
        </h2>
        <div className="mt-6">
          <EnListingIndex properties={properties} isDemo={isDemo} heading={t('en', 'home.recentListings')} />
        </div>
      </main>
      <EnFooter />
    </div>
  )
}
