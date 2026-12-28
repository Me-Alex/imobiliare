import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'

export const metadata: Metadata = {
  title: 'Performanță | HQS Imobiliare',
  description: 'Interes, feedback și recomandări pentru proprietățile tale.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="owner-dashboard" /> }
