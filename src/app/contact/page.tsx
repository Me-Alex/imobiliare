import type { Metadata } from 'next'
import { PlatformApp } from '@/components/platform-app'

export const metadata: Metadata = {
  title: 'Contact | HQS Imobiliare',
  description: 'Contactează HQS Imobiliare pentru cumpărare, vânzare sau închiriere în București.',
  alternates: { canonical: '/contact' },
}

export default function Route() { return <PlatformApp initialPage="contact" /> }
