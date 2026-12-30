import type { Metadata } from 'next'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { PriceDropsPage } from '@/components/price-drops/price-drops-page'
import { parsePriceDropWindow } from '@/lib/price-drops'
import { getPriceDropBoardServer } from '@/lib/price-drops-server'

export const dynamic = 'force-dynamic'

/**
 * SEO decision: indexable, like /indice-preturi — public recorded
 * content with its methodology and counts on the page. The ?zile=90
 * variant canonicalises to /reduceri-pret (the 30-day board), and only
 * the base path enters the sitemap.
 */
export const metadata: Metadata = {
  title: 'Reduceri de preț înregistrate | HQS Imobiliare',
  description:
    'Reducerile de preț înregistrate pe platformă în ultimele 30 sau 90 de zile: doar schimbări reale din istoricul de prețuri, în aceeași monedă, la anunțuri încă publicate, cu procent, sumă și n=, fără anunțuri demonstrative sau estimări.',
  alternates: { canonical: '/reduceri-pret' },
  openGraph: {
    title: 'Reduceri de preț înregistrate | HQS Imobiliare',
    description: 'Doar reduceri înregistrate, în fereastră declarată, cu n=.',
    url: '/reduceri-pret',
    type: 'website',
  },
}

interface PriceDropsRouteProps {
  searchParams: Promise<{ zile?: string | string[] }>
}

export default async function PriceDropsRoute({ searchParams }: PriceDropsRouteProps) {
  const params = await searchParams
  const windowDays = parsePriceDropWindow(params.zile)
  const result = await getPriceDropBoardServer(windowDays)
  return (
    <>
      <PublicHeader />
      <PriceDropsPage
        board={result.board}
        unavailable={result.unavailable}
        truncated={result.truncated}
        historyLimit={result.historyLimit}
        firstRecordedChangeAt={result.firstRecordedChangeAt}
      />
      <PublicFooter />
    </>
  )
}
