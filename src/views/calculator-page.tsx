'use client'

import { Calculator } from 'lucide-react'
import { MortgageCalculator } from '@/components/features/mortgage-calculator'
import { PageHero } from '@/components/layout/page-hero'
import { MarketToolsNav } from '@/components/layout/market-tools-nav'

export function CalculatorPage() {
  return (
    <>
      <PageHero
        variant="border"
        icon={Calculator}
        title="Calculator Credit Ipotecar"
        description="Simulează rata lunară, avansul necesar și graficul complet de rambursare."
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Calculator credit' }]}
      />

      <MarketToolsNav />

      <MortgageCalculator />
    </>
  )
}
