import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Administrare | HQS Imobiliare',
  description: 'Controlul operațiunilor platformei.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="admin" /> }
