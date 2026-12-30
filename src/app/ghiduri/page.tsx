import type { Metadata } from 'next'
import { GuidesHub } from '@/components/guides/guide-pages'
import { languageAlternates, t } from '@/lib/i18n'

export const metadata: Metadata = {
  title: 'Ghiduri imobiliare pentru București | HQS Imobiliare',
  description: t('ro', 'guides.lead'),
  alternates: { canonical: '/ghiduri', ...languageAlternates('/ghiduri', '/en/guides') },
  openGraph: {
    title: 'Ghiduri imobiliare pentru București',
    description: t('ro', 'guides.lead'),
    url: '/ghiduri',
    type: 'website',
    locale: 'ro_RO',
  },
}

export default function GuidesRoute() {
  return <GuidesHub locale="ro" />
}
