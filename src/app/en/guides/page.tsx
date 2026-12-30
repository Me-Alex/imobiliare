import type { Metadata } from 'next'
import { GuidesHub } from '@/components/guides/guide-pages'
import { languageAlternates, t } from '@/lib/i18n'

/** English guides hub (Phase 27), hreflang counterpart of /ghiduri. */
export const metadata: Metadata = {
  title: 'Property guides for Bucharest | HQS Imobiliare',
  description: t('en', 'guides.lead'),
  alternates: { canonical: '/en/guides', ...languageAlternates('/ghiduri', '/en/guides') },
  openGraph: {
    title: 'Property guides for Bucharest',
    description: t('en', 'guides.lead'),
    url: '/en/guides',
    type: 'website',
    locale: 'en_GB',
  },
}

export default function EnglishGuidesPage() {
  return <GuidesHub locale="en" />
}
