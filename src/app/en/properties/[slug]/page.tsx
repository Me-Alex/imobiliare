import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { EnFooter, EnHeader } from '@/components/en-chrome'
import { languageAlternates, t } from '@/lib/i18n'
import { getPropertyBySlugServer } from '@/lib/property-server'
import { formatPrice } from '@/lib/utils'

/**
 * English read-only listing detail (Phase 9 slice 2): chrome labels in
 * English, listing title/description in Romanian as published and
 * labelled — never machine-translated. The full interactive listing
 * (trust checklist, offer calculator, viewings) stays on the Romanian
 * route, linked prominently.
 */
interface EnglishPropertyRouteProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: EnglishPropertyRouteProps): Promise<Metadata> {
  const { slug } = await params
  const property = await getPropertyBySlugServer(slug)
  if (!property) {
    return { title: 'Listing unavailable | HQS Imobiliare', robots: { index: false, follow: false } }
  }
  return {
    title: `${property.title} | HQS Imobiliare`,
    description:
      'Listing details in Bucharest. Title and description are in Romanian, as published; open the Romanian page for the full listing.',
    alternates: {
      canonical: `/en/properties/${slug}`,
      ...languageAlternates(`/proprietati/${slug}`, `/en/properties/${slug}`),
    },
    ...(property.isDemo ? { robots: { index: false, follow: false } } : {}),
  }
}

export default async function EnglishPropertyPage({ params }: EnglishPropertyRouteProps) {
  const { slug } = await params
  const property = await getPropertyBySlugServer(slug)
  if (!property) notFound()

  const rows: Array<[string, string]> = [
    [t('en', 'detail.price'), formatPrice(property.price, property.currency)],
    [t('en', 'detail.area'), property.areaSqm > 0 ? `${property.areaSqm} m²` : t('en', 'detail.notSpecified')],
    [t('en', 'detail.rooms'), property.rooms ? String(property.rooms) : t('en', 'detail.notSpecified')],
    [t('en', 'detail.bathrooms'), property.bathrooms ? String(property.bathrooms) : t('en', 'detail.notSpecified')],
    [t('en', 'detail.zone'), `${property.zone}, ${property.city}`],
    [t('en', 'detail.floor'), property.floor !== null ? String(property.floor) : t('en', 'detail.notSpecified')],
    [t('en', 'detail.yearBuilt'), property.yearBuilt ? String(property.yearBuilt) : t('en', 'detail.notSpecified')],
  ]

  return (
    <div lang="en">
      <EnHeader path={`/en/properties/${slug}`} />
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <Link href="/en/properties" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
          ← {t('en', 'detail.backToCatalog')}
        </Link>
        <h1 lang="ro" className="mt-4 font-display text-3xl font-medium tracking-tight">
          {property.title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {t('en', 'content.listingLanguageNote')}
        </p>
        {property.isDemo ? (
          <p className="mt-4 rounded-lg border border-amber-600/50 bg-amber-500/10 p-4 text-sm">
            {t('en', 'detail.demo')}
          </p>
        ) : null}

        <dl className="mt-8 divide-y divide-border rounded-lg border border-border bg-card">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 p-4">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>

        {property.description ? (
          <section className="mt-8">
            <h2 className="font-display text-xl font-medium">{t('en', 'detail.description')}</h2>
            <p lang="ro" className="mt-3 whitespace-pre-line leading-relaxed text-muted-foreground">
              {property.description}
            </p>
          </section>
        ) : null}

        <Link
          href={`/proprietati/${slug}`}
          hrefLang="ro"
          className="mt-10 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          {t('en', 'detail.openRomanian')}
        </Link>
      </main>
      <EnFooter />
    </div>
  )
}
