import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'

export const metadata: Metadata = {
  title: 'Profil | HQS Imobiliare',
  description: 'Datele și preferințele contului.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="profil" /> }
