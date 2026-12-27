import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Clienți și solicitări | HQS Imobiliare',
  description: 'Solicitări, contacte și următoarea acțiune.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="crm" /> }
