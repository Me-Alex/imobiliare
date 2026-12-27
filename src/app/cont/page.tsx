import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Contul meu | HQS Imobiliare',
  description: 'Dosarele și prioritățile contului tău.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="dashboard" /> }
