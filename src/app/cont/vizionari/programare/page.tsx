import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Programează o vizionare | HQS Imobiliare',
  description: 'Alege proprietatea și intervalul pentru vizionare.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="programare-vizionare" /> }
