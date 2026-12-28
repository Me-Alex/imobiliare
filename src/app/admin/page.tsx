import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Operațiuni și audit | HQS Imobiliare',
  description: 'Cozi de lucru, moderare și jurnal de audit.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="admin" /> }
