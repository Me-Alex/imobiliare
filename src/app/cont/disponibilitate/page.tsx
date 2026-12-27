import type { Metadata } from 'next'
import { PlatformApp } from '@/app/page'

export const metadata: Metadata = {
  title: 'Disponibilitatea echipei | HQS Imobiliare',
  description: 'Agenda echipei și intervalele libere.',
  robots: { index: false, follow: false },
}

export default function Route() { return <PlatformApp initialPage="disponibilitate-staff" /> }
