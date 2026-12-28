import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'

export const metadata: Metadata = {
  title: 'Vizionările mele | HQS Imobiliare',
  description: 'Programări, prezență și feedback pentru vizionări.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="vizionarile-mele" /> }
