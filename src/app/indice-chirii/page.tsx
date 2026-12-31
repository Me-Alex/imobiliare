import type { Metadata } from 'next'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { RentIndexPage } from '@/components/rent-index/rent-index-page'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getRecordedPriceHistoryRows } from '@/lib/supabase-properties'
import { PRICE_INDEX_HISTORY_LIMIT } from '@/lib/price-index'
import { computeRentIndex, RENT_INDEX_CATALOGUE_LIMIT } from '@/lib/rent-index'

export const dynamic = 'force-dynamic'

/**
 * SEO decision: indexable, like /indice-preturi — public recorded content
 * with its methodology and counts on the page. Recorded rent changes and
 * the current asking snapshot are separate figures; neither is a
 * transacted or market rent.
 */
export const metadata: Metadata = {
  title: 'Indicele chiriilor înregistrate în București | HQS Imobiliare',
  description:
    'Chiriile înregistrate pe platformă, lună cu lună: mediană €/lună cu mărimea eșantionului (n=), pauze declarate, fără luni completate — separat de instantaneul chiriilor cerute acum în anunțurile publicate.',
  alternates: { canonical: '/indice-chirii' },
  openGraph: {
    title: 'Indicele chiriilor înregistrate | HQS Imobiliare',
    description: 'Doar din schimbări de chirie înregistrate, cu n= la fiecare punct.',
    url: '/indice-chirii',
    type: 'website',
  },
}

export default async function RentIndexRoute() {
  const catalogue = await getPublishedPropertiesServer(RENT_INDEX_CATALOGUE_LIMIT)
  // Demo listings never enter the index; when the demo catalogue is being
  // served there is no real history to read either.
  const history = catalogue.isDemo
    ? { rows: [], truncated: false, unavailable: false }
    : await getRecordedPriceHistoryRows(catalogue.properties.map((p) => p.id))
  const result = computeRentIndex(catalogue.properties, history.rows)
  return (
    <>
      <PublicHeader />
      <RentIndexPage
        result={result}
        catalogueIsDemo={catalogue.isDemo}
        historyUnavailable={history.unavailable}
        truncated={history.truncated}
        historyLimit={PRICE_INDEX_HISTORY_LIMIT}
        catalogueLimit={RENT_INDEX_CATALOGUE_LIMIT}
      />
      <PublicFooter />
    </>
  )
}
