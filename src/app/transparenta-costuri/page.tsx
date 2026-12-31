import type { Metadata } from 'next'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { EnergyCostPage } from '@/components/energy-cost/energy-cost-page'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import {
  computeEnergyCostTransparency,
  ENERGY_COST_CATALOGUE_LIMIT,
} from '@/lib/energy-cost-transparency'

export const dynamic = 'force-dynamic'

/**
 * SEO decision: indexable, like /indice-chirii — public declared-field
 * aggregates with methodology, coverage denominators and unknown counts
 * on the page. Declared values only; nothing estimated or benchmarked.
 */
export const metadata: Metadata = {
  title: 'Transparență energetică și de costuri | HQS Imobiliare',
  description:
    'Ce declară anunțurile publicate despre clasa energetică, costurile lunare și comision — cu n=, numitor de acoperire și necunoscute numărate, fără estimări. Declarat separat de verificat; certificatele expirate numărate ca expirate.',
  alternates: { canonical: '/transparenta-costuri' },
  openGraph: {
    title: 'Transparență energetică și de costuri | HQS Imobiliare',
    description: 'Doar din câmpuri declarate, cu n= și necunoscute la fiecare cifră.',
    url: '/transparenta-costuri',
    type: 'website',
  },
}

export default async function EnergyCostTransparencyRoute() {
  const catalogue = await getPublishedPropertiesServer(ENERGY_COST_CATALOGUE_LIMIT)
  const result = computeEnergyCostTransparency(catalogue.properties)
  return (
    <>
      <PublicHeader />
      <EnergyCostPage
        result={result}
        catalogueIsDemo={catalogue.isDemo}
        catalogueLimit={ENERGY_COST_CATALOGUE_LIMIT}
      />
      <PublicFooter />
    </>
  )
}
