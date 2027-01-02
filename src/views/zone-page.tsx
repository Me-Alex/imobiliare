'use client'

import { useState } from 'react'
import { Compass, Layers, MapPin, Trees } from 'lucide-react'
import { ZoneCards } from '@/components/zone/zone-cards'
import { ZoneMap } from '@/components/zone/zone-map'
import { NeighborhoodInsights } from '@/components/zone/neighborhood-insights'
import { PageHero } from '@/components/layout/page-hero'
import { PageContainer } from '@/components/layout/page-shell'
import { MarketToolsNav } from '@/components/layout/market-tools-nav'

type ZoneViewTab = 'map' | 'cards' | 'insights'

export function ZonePage() {
  const [activeTab, setActiveTab] = useState<ZoneViewTab>('map')

  return (
    <>
      <PageHero
        variant="border"
        icon={MapPin}
        title="Zone și Cartiere București"
        description="Explorează cele 6 sectoare, prețurile medii pe cartiere și profilul fiecărei zone."
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Zone București' }]}
      />

      <MarketToolsNav />

      <PageContainer className="pt-6">
        <div
          role="tablist"
          aria-label="Mod explorare zone București"
          className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full border bg-card p-1 shadow-2xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'map'}
            onClick={() => setActiveTab('map')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === 'map'
                ? 'bg-primary text-primary-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Harta sectoarelor</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cards'}
            onClick={() => setActiveTab('cards')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === 'cards'
                ? 'bg-primary text-primary-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Prețuri pe cartiere</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'insights'}
            onClick={() => setActiveTab('insights')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === 'insights'
                ? 'bg-primary text-primary-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Trees className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Profil & facilități</span>
          </button>
        </div>
      </PageContainer>

      {activeTab === 'map' ? (
        <ZoneMap />
      ) : activeTab === 'cards' ? (
        <ZoneCards />
      ) : (
        <NeighborhoodInsights />
      )}
    </>
  )
}
