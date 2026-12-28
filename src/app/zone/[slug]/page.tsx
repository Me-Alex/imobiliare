import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'

export const metadata: Metadata = {
  title: 'Zonă din București | HQS Imobiliare',
  description: 'Date orientative despre zonă și proprietățile disponibile.',
}

export default function ZoneDetailRoute() { return <PlatformApp initialPage="zona" /> }
