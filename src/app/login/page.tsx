import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Autentificare | HQS Imobiliare',
  description: 'Intră în contul HQS Imobiliare.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="login" /> }
