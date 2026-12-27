'use client'

import { useMemo } from 'react'
import { MapPin, Home, TrendingUp, TrendingDown } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { useZones } from '@/hooks/use-properties'
import { formatPrice, formatSector } from '@/lib/utils'

// Flat single-accent scale: intensity of the primary fill encodes demand level.
const demandDotColors: Record<string, string> = {
  Ridicata: 'bg-primary',
  'Ridicată': 'bg-primary',
  Mare: 'bg-primary/70',
  Moderata: 'bg-primary/40',
  'Moderată': 'bg-primary/40',
  'Scăzuta': 'bg-muted-foreground/40',
  Scazuta: 'bg-muted-foreground/40',
  'Scăzută': 'bg-muted-foreground/40',
}

const demandTrend: Record<string, 'up' | 'down' | 'stable'> = {
  Ridicata: 'up',
  'Ridicată': 'up',
  Mare: 'up',
  Moderata: 'stable',
  'Moderată': 'stable',
  'Scăzuta': 'down',
  Scazuta: 'down',
  'Scăzută': 'down',
}

const demandBadgeVariant: Record<string, 'secondary' | 'outline'> = {
  Ridicata: 'secondary',
  'Ridicată': 'secondary',
  Mare: 'secondary',
  Moderata: 'secondary',
  'Moderată': 'secondary',
  Scăzuta: 'outline',
  Scazuta: 'outline',
  'Scăzută': 'outline',
}

export function ZoneCards() {
  const { data: zones, isLoading } = useZones()

  const sortedZones = useMemo(() => {
    if (!zones) return []
    return [...zones].sort((a, b) => (b.avgPriceSqm || 0) - (a.avgPriceSqm || 0))
  }, [zones])

  if (isLoading) {
    return (
      <section id="zone" className="py-16 scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Skeleton className="h-8 w-48 mb-8" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-44 rounded-lg" />
            ))}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section id="zone" className="py-16 scroll-mt-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div>
          <div className="mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Cartiere</p>
            <h2 className="mt-2 font-display text-3xl font-medium tracking-tight">Zone din București</h2>
            <p className="text-muted-foreground mt-2">Prețuri medii orientative pe zonă. Verifică anunțurile concrete înainte de o decizie; zonele marcate Demo folosesc date demonstrative.</p>
          </div>

          <hr className="section-divider mb-8" />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {sortedZones.map((zone) => {
              const demandColor = demandDotColors[zone.demand] || 'bg-muted-foreground/40'
              const badgeVariant = demandBadgeVariant[zone.demand] || 'outline'
              const popularFor: string[] = zone.popularFor ? JSON.parse(zone.popularFor) : []
              const trend = demandTrend[zone.demand] || 'stable'
              const barWidth = ['Ridicata', 'Ridicată'].includes(zone.demand) ? '95%' : zone.demand === 'Mare' ? '75%' : ['Moderata', 'Moderată'].includes(zone.demand) ? '50%' : '25%'

              return (
                <div key={zone.id} className="h-full">
                  <Card className="h-full gap-0 rounded-lg border-border bg-card py-0 shadow-none transition-colors hover:border-primary/40">
                    <CardContent className="flex h-full flex-col p-5">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent">
                            <MapPin className="h-4 w-4 text-primary" />
                          </div>
                          <div>
                            <h3 className="font-display text-base font-medium leading-tight"><a href={`/zone/${zone.slug}`} className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">{zone.name}</a></h3>
                            {zone.sector && <p className="text-xs text-muted-foreground">{formatSector(zone.sector)}</p>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className={`h-2 w-2 rounded-full ${demandColor}`} />
                          <span className="text-[11px] text-muted-foreground">{zone.demand}</span>
                          {zone.isDemo && <Badge variant="outline" className="text-[10px] h-5 px-1.5">Demo</Badge>}
                        </div>
                      </div>

                      {zone.avgPriceSqm && (
                        <div className="mb-3 flex items-center gap-1.5">
                          <div className="text-lg font-semibold tabular-nums text-foreground">
                            {formatPrice(zone.avgPriceSqm)}<span className="text-xs font-normal text-muted-foreground">/m² orientativ</span>
                          </div>
                          {trend === 'up' && (
                            <TrendingUp className="h-4 w-4 text-primary" />
                          )}
                          {trend === 'down' && (
                            <TrendingDown className="h-4 w-4 text-muted-foreground" />
                          )}
                        </div>
                      )}

                      {/* Demand meter: hairline track, flat primary fill */}
                      <div className="mb-3">
                        <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                          <span>Nivel cerere</span>
                          <Badge variant={badgeVariant} className="text-[10px] h-5 px-1.5">
                            {zone.demand}
                          </Badge>
                        </div>
                        <div className="h-[3px] overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary" style={{ width: barWidth }} />
                        </div>
                      </div>

                      {/* Popular for */}
                      {popularFor.length > 0 && (
                        <div className="mt-auto border-t border-border pt-3">
                          <p className="text-[11px] text-muted-foreground mb-1.5">Popular pentru:</p>
                          <div className="flex flex-wrap gap-1">
                            {popularFor.slice(0, 3).map((item) => (
                              <span key={item} className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground bg-muted rounded-md px-1.5 py-0.5">
                                <Home className="h-2.5 w-2.5" />
                                {item}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {zone._count && zone._count.properties > 0 && (
                        <div className="mt-3 flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
                          <Home className="h-3 w-3" />
                          {zone._count.properties} proprietăți
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
