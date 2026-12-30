import type { Metadata } from 'next'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { SharedShortlistPage } from '@/components/shortlist/shared-shortlist'

export const metadata: Metadata = {
  title: 'Listă scurtă partajată | HQS Imobiliare',
  description:
    'Selecție de anunțuri partajată prin link, doar pentru citire. Linkul conține doar identificatorii anunțurilor.',
  // A shared selection is private-by-link: never index it, never put it
  // in the sitemap. Deliberately NOT disallowed in robots.txt — crawlers
  // must be able to fetch the page to honour this noindex.
  robots: { index: false, follow: false },
}

export default function Route() {
  return (
    <>
      <PublicHeader />
      <SharedShortlistPage />
      <PublicFooter />
    </>
  )
}
