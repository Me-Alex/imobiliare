import type { Metadata } from 'next'
import Link from 'next/link'
import { EnCalculator } from '@/components/en-calculator'
import { EnFooter, EnHeader } from '@/components/en-chrome'
import { languageAlternates, t } from '@/lib/i18n'

/**
 * English calculator (Phase 10 slice 2), hreflang counterpart of
 * /calculator-ipotecar. Same computation libs; unknown fees stay
 * unknown and totals are labelled partial.
 */
export const metadata: Metadata = {
  title: 'Mortgage and total cost calculator — Bucharest | HQS Imobiliare',
  description:
    'Estimate the monthly payment and total acquisition cost from your own bank offer and quotes. Unknown fees are never invented.',
  alternates: {
    canonical: '/en/calculator',
    ...languageAlternates('/calculator-ipotecar', '/en/calculator'),
  },
  openGraph: {
    title: 'Mortgage and total cost calculator | HQS Imobiliare',
    description: 'Your figures, unknown costs labelled, partial totals stated.',
    url: '/en/calculator',
    type: 'website',
    locale: 'en_GB',
  },
}

export default function EnglishCalculatorPage() {
  return (
    <div lang="en">
      <EnHeader path="/en/calculator" />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
          {t('en', 'calculator.title')}
        </h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
          {t('en', 'calculator.lead')}
        </p>
        <div className="mt-10">
          <EnCalculator />
        </div>
        <p className="mt-10 text-sm text-muted-foreground">
          The full Romanian calculator also models offer scenarios against the
          asking price and the zone median:{' '}
          <Link
            href="/calculator-ipotecar"
            hrefLang="ro"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            calculator în română
          </Link>
          .
        </p>
      </main>
      <EnFooter />
    </div>
  )
}
