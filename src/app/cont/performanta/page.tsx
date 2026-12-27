import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Performanță | HQS Imobiliare',
  description: 'Interes, feedback și recomandări pentru proprietățile tale.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="owner-dashboard" /> }
