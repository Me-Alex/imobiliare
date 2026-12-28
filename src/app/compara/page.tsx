import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Comparare proprietăți | HQS Imobiliare',
  description: 'Compară proprietăți una lângă alta: preț, suprafață, mediana zonei și compromisuri.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="compara" /> }
