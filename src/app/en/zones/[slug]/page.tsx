import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { EnFooter, EnHeader, EnListingIndex } from '@/components/en-chrome'
import { EnZoneOsm } from '@/components/en-zone-osm'
import { ZoneTypeLinks } from '@/components/seo/zone-type-landing'
import { InternalLinksSection } from '@/components/seo/internal-links'
import { buildInternalLinks, countRealListingsByZone, zoneIndexable } from '@/lib/internal-linking'
import { zoneTypeCombosForZone } from '@/lib/programmatic-seo'
import { languageAlternates, t } from '@/lib/i18n'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getZoneBySlugServer, getZonesServer } from '@/lib/zone-server'
import { computeZoneEvidence, listingsInZone } from '@/lib/zone-evidence'
import { formatPrice } from '@/lib/utils'

export const dynamic = 'force-dynamic'

interface EnZoneRouteProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: EnZoneRouteProps): Promise<Metadata> {
  const { slug } = await params
  const [{ zone, isDemo }, catalogue] = await Promise.all([
    getZoneBySlugServer(slug),
    getPublishedPropertiesServer(500),
  ])
  if (!zone) {
    return { title: 'Bucharest zone | HQS Imobiliare', robots: { index: false, follow: false } }
  }
  // Phase 95 thin-page guard (mirrors the RO zone page).
  const realCount =
    countRealListingsByZone(catalogue.properties, [zone], {
      catalogueIsDemo: catalogue.isDemo,
    }).get(zone.slug) ?? 0
  const thin = !zoneIndexable(zone, realCount, {
    catalogueIsDemo: catalogue.isDemo,
  })
  return {
    title: `${zone.name}, Bucharest — prices and surroundings | HQS Imobiliare`,
    description: `Computed sale median with sample size, real listings, and OpenStreetMap surroundings for ${zone.name}.`,
    alternates: {
      canonical: `/en/zones/${zone.slug}`,
      ...languageAlternates(`/zone/${zone.slug}`, `/en/zones/${zone.slug}`),
    },
    ...(isDemo || zone.isDemo ? { robots: { index: false, follow: false } } : thin ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title: `${zone.name}, Bucharest | HQS Imobiliare`,
      description: 'Computed median with sample size and OSM surroundings.',
      url: `/en/zones/${zone.slug}`,
      type: 'website',
      locale: 'en_GB',
    },
  }
}

export default async function EnglishZoneDetailPage({ params }: EnZoneRouteProps) {
  const { slug } = await params
  const [{ zone, isDemo }, catalogue, { zones }] = await Promise.all([
    getZoneBySlugServer(slug),
    getPublishedPropertiesServer(500),
    getZonesServer(),
  ])
  if (!zone) notFound()

  const evidence = computeZoneEvidence(catalogue.properties, zone.name)
  // Phase 18: internal links only to qualifying zone+type combos.
  const typeCombos = zoneTypeCombosForZone(catalogue.properties, zone, {
    catalogueIsDemo: catalogue.isDemo,
  })
  const inZone = listingsInZone(catalogue.properties, zone.name).slice(0, 24)

  return (
    <div lang="en">
      <EnHeader path={`/en/zones/${zone.slug}`} />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-sm text-muted-foreground">
          <Link href="/en/zones" className="underline-offset-4 hover:underline">
            {t('en', 'zones.backToZones')}
          </Link>
        </p>
        <h1 className="mt-4 font-display text-3xl font-medium tracking-tight sm:text-4xl">
          <span lang="ro">{zone.name}</span>
          {zone.isDemo || isDemo ? ' · Demo' : ''}
        </h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
          {t('en', 'zones.lead')}
        </p>

        <dl className="mt-8 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {t('en', 'zones.medianPerSqm')}
            </dt>
            <dd className="mt-1 text-lg tabular-nums">
              {evidence.medianPricePerSqm !== null
                ? `${Math.round(evidence.medianPricePerSqm).toLocaleString('en-GB')} €/m² (n=${evidence.saleSample})`
                : `${t('en', 'zones.insufficient')} (n=${evidence.saleSample})`}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Median sale price
            </dt>
            <dd className="mt-1 text-lg tabular-nums">
              {evidence.medianSalePrice !== null
                ? `${formatPrice(evidence.medianSalePrice, 'EUR')} (n=${evidence.saleSample})`
                : `${t('en', 'zones.insufficient')} (n=${evidence.saleSample})`}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Median rent
            </dt>
            <dd className="mt-1 text-lg tabular-nums">
              {evidence.medianRent !== null
                ? `${formatPrice(evidence.medianRent, 'EUR')}/month (n=${evidence.rentSample})`
                : `${t('en', 'zones.insufficient')} (n=${evidence.rentSample})`}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {t('en', 'zones.listings')}
            </dt>
            <dd className="mt-1 text-lg tabular-nums">
              {evidence.realListings} ({evidence.saleCount} sale · {evidence.rentCount} rent)
            </dd>
          </div>
        </dl>

        <ZoneTypeLinks combos={typeCombos} locale="en" zoneName={zone.name} />

        <InternalLinksSection
          locale="en"
          links={buildInternalLinks({
            properties: catalogue.properties,
            zones,
            locale: 'en',
            catalogueIsDemo: catalogue.isDemo,
            excludeZoneSlug: zone.slug,
          })}
        />

        <section aria-labelledby="en-zone-surroundings" className="mt-12 border-t border-border pt-8">
          <h2 id="en-zone-surroundings" className="font-display text-2xl font-medium tracking-tight">
            {t('en', 'zones.surroundings')}
          </h2>
          <div className="mt-6">
            <EnZoneOsm slug={zone.slug} />
          </div>
        </section>

        <section aria-labelledby="en-zone-listings" className="mt-12 border-t border-border pt-8">
          <h2 id="en-zone-listings" className="font-display text-2xl font-medium tracking-tight">
            {t('en', 'zones.inZone')}
          </h2>
          <div className="mt-5">
            <EnListingIndex
              properties={inZone}
              isDemo={catalogue.isDemo}
              heading={t('en', 'zones.inZone')}
            />
          </div>
          <p className="mt-6 text-sm">
            <Link
              href={`/zone/${zone.slug}`}
              hrefLang="ro"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {t('en', 'zones.openRomanian')}
            </Link>
          </p>
        </section>
      </main>
      <EnFooter />
    </div>
  )
}
