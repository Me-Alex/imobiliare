import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'

export const metadata: Metadata = {
  title: 'Căutări salvate | HQS Imobiliare',
  description: 'Criteriile de căutare salvate.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="cautari-salvate" /> }
