import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'

export const metadata: Metadata = {
  title: 'Favorite | HQS Imobiliare',
  description: 'Proprietățile salvate pentru comparație.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="favorite" /> }
