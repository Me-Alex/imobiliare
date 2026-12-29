import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'
import { languageAlternates } from '@/lib/i18n'

export const metadata: Metadata = {
  title: 'Calculator ipotecar București | HQS Imobiliare',
  description: 'Estimează rata lunară și costul total al creditului ipotecar, cu ipoteze transparente.',
  alternates: {
    canonical: '/calculator-ipotecar',
    ...languageAlternates('/calculator-ipotecar', '/en/calculator'),
  },
}

export default function Route() { return <PlatformApp initialPage="calculator" /> }
