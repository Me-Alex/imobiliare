import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Tranzacțiile mele | HQS Imobiliare',
  description: 'Oferte, documente și pașii următori ai tranzacției.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="deal-room" /> }
