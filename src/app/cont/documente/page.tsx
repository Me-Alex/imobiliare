import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Documente | HQS Imobiliare',
  description: 'Documente, versiuni și semnături.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="documente" /> }
