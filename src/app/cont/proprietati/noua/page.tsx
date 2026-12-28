import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'

export const metadata: Metadata = {
  title: 'Adaugă proprietate | HQS Imobiliare',
  description: 'Publică un anunț nou.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="adauga-proprietate" /> }
