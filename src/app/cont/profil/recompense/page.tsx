import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'

export const metadata: Metadata = {
  title: 'Recompense | HQS Imobiliare',
  description: 'Monede HQS: sold, activitate și recompense.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="monede" /> }
