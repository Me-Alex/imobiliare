'use client'

import { BarChart3 } from 'lucide-react'
import { MarketAnalytics } from '@/components/features/market-analytics'
import { PageHero } from '@/components/layout/page-hero'
import { MarketToolsNav } from '@/components/layout/market-tools-nav'

export function AnalizaPage() {
  return (
    <>
      <PageHero
        variant="border"
        icon={BarChart3}
        title="Analiza de Piață București"
        description="Tendințe de preț pe m², evoluție săptămânală și raportul cerere-ofertă în București."
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Analiza pieței' }]}
      />

      <MarketToolsNav />

      <MarketAnalytics />
    </>
  )
}
