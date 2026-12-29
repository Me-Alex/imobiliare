import type { Metadata } from 'next'
import Link from 'next/link'
import { EnFooter, EnHeader } from '@/components/en-chrome'
import { languageAlternates, t } from '@/lib/i18n'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getZonesServer } from '@/lib/zone-server'
import { aggregateZoneEvidence } from '@/lib/zone-evidence'

/**
 * English zone index (Phase 10 slice 2), hreflang counterpart of /zone.
 * Medians are computed from real published listings with n= shown;
 * demo zones are labelled and contribute no figure.
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Bucharest zones and neighbourhoods | HQS Imobiliare',
  description:
    'Zone medians computed from real published listings, with sample sizes shown and insufficient-data states instead of estimates.',
  alternates: { canonical: '/en/zones', ...languageAlternates('/zone', '/en/zones') },
  openGraph: {
    title: 'Bucharest zones | HQS Imobiliare',
    description: 'Computed zone medians with sample sizes.',
    url: '/en/zones',
    type: 'website',
    locale: 'en_GB',
  },
}

export default async function EnglishZonesPage() {
  const [{ zones, isDemo }, catalogue] = await Promise.all([
    getZonesServer(),
    getPublishedPropertiesServer(500),
  ])
  const rows = aggregateZoneEvidence(zones, catalogue.properties)
  return (
    <div lang="en">
      <EnHeader path="/en/zones" />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
          {t('en', 'zones.title')}
        </h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
          {t('en', 'zones.lead')}
        </p>
        {isDemo ? (
          <p className="mt-4 text-sm text-muted-foreground">{t('en', 'zones.demoNote')}</p>
        ) : null}
        <ul aria-label={t('en', 'zones.title')} className="mt-10 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map(({ zone, evidence }) => (
            <li key={zone.slug} className="border-b border-border/60 pb-3">
              <Link href={`/en/zones/${zone.slug}`} className="font-medium hover:underline">
                <span lang="ro">{zone.name}</span>
                {zone.isDemo ? ' · Demo' : ''}
              </Link>
              <p className="mt-1 text-sm tabular-nums text-muted-foreground">
                {evidence.medianPricePerSqm !== null
                  ? `${t('en', 'zones.medianPerSqm')}: ${Math.round(evidence.medianPricePerSqm).toLocaleString('en-GB')} €/m² (n=${evidence.saleSample})`
                  : `${t('en', 'zones.insufficient')} (n=${evidence.saleSample})`}
                {' · '}
                {evidence.realListings} {t('en', 'zones.listings')}
              </p>
            </li>
          ))}
        </ul>
      </main>
      <EnFooter />
    </div>
  )
}
