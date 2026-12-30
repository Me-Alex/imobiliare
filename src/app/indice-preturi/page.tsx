import type { Metadata } from 'next'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { PriceIndexPage } from '@/components/price-index/price-index-page'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getRecordedPriceHistoryRows } from '@/lib/supabase-properties'
import { computeZonePriceIndex, PRICE_INDEX_HISTORY_LIMIT } from '@/lib/price-index'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Indicele prețurilor pe zone în București | HQS Imobiliare',
  description:
    'Evoluția lunară a prețurilor cerute pe zone, calculată doar din schimbările de preț înregistrate pe platformă: mediană €/m² și chirie mediană cu mărimea eșantionului (n=), pauze declarate, fără luni completate sau estimate.',
  alternates: { canonical: '/indice-preturi' },
  openGraph: {
    title: 'Indicele prețurilor pe zone | HQS Imobiliare',
    description: 'Doar din schimbări de preț înregistrate, cu n= la fiecare punct.',
    url: '/indice-preturi',
    type: 'website',
  },
}

export default async function PriceIndexRoute() {
  const catalogue = await getPublishedPropertiesServer(500)
  // Demo listings never enter the index; when the demo catalogue is being
  // served there is no real history to read either.
  const history = catalogue.isDemo
    ? { rows: [], truncated: false, unavailable: false }
    : await getRecordedPriceHistoryRows(catalogue.properties.map((p) => p.id))
  const result = computeZonePriceIndex(catalogue.properties, history.rows)
  return (
    <>
      <PublicHeader />
      <PriceIndexPage
        result={result}
        catalogueIsDemo={catalogue.isDemo}
        historyUnavailable={history.unavailable}
        truncated={history.truncated}
        historyLimit={PRICE_INDEX_HISTORY_LIMIT}
      />
      <PublicFooter />
    </>
  )
}
