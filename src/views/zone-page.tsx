'use client'

import { MapPin, Navigation, Layers, Compass } from 'lucide-react'
import { ZoneCards } from '@/components/zone/zone-cards'
import { ZoneMap } from '@/components/zone/zone-map'
import { NeighborhoodInsights } from '@/components/zone/neighborhood-insights'
import { PageHero } from '@/components/layout/page-hero'

export function ZonePage() {
  return (
    <>
      <PageHero
        icon={MapPin}
        title="Zone din București"
        description="Explorează fiecare zonă; prețurile medii sunt orientative și trebuie verificate pe anunțuri"
        breadcrumb={[{ label: 'Acasă', page: 'acasa' }, { label: 'Zone' }]}
      >
        {/* Quick zone stats */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mt-6">
          {[
            { icon: Compass, label: 'Sectoare', value: '6 sectoare', desc: 'București, pe sectoare' },
            { icon: Layers, label: 'Cartiere', value: 'Cartiere', desc: 'Prețuri orientative, cu limitele datelor' },
            { icon: Navigation, label: 'Hartă interactivă', value: 'Alege o zonă', desc: 'Filtrează după sector' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-none"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                <stat.icon className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-medium">{stat.value}</div>
                <div className="text-xs text-muted-foreground">{stat.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </PageHero>

      {/* Interactive Zone Map */}
      <ZoneMap />

      <hr className="section-divider" />

      {/* Zone Cards */}
      <ZoneCards />

      <hr className="section-divider" />

      {/* Neighborhood Insights */}
      <NeighborhoodInsights />
    </>
  )
}