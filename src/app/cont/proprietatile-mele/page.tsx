import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Proprietățile mele | HQS Imobiliare',
  description: 'Anunțuri, stare și administrare.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="proprietatile-mele" /> }
