import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'

export const metadata: Metadata = {
  title: 'Calculator ipotecar București | HQS Imobiliare',
  description: 'Estimează rata lunară și costul total al creditului ipotecar, cu ipoteze transparente.',
  alternates: { canonical: '/calculator-ipotecar' },
}

export default function Route() { return <PlatformApp initialPage="calculator" /> }
