'use client'

import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { TrendingUp, BarChart3, PieChartIcon, DollarSign, Clock } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, Pie, PieChart, Cell, XAxis, YAxis, CartesianGrid } from 'recharts'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { useMarketData, useProperties } from '@/hooks/use-properties'
import { computePlatformMedianPricePerSqm, propertyTypeLabel } from '@/lib/zone-evidence'

const priceTrendConfig: ChartConfig = {
  avgPriceSqm: {
    label: 'Preț mediu/m²',
    color: 'var(--chart-1)',
  },
}

const listingSoldConfig: ChartConfig = {
  totalListed: {
    label: 'Listate',
    color: 'var(--chart-1)',
  },
  soldCount: {
    label: 'Vândute',
    color: 'var(--chart-3)',
  },
}

const typeConfig: ChartConfig = {
  APARTMENT: { label: 'Apartament', color: 'var(--chart-1)' },
  HOUSE: { label: 'Casă', color: 'var(--chart-2)' },
  VILLA: { label: 'Vilă', color: 'var(--chart-3)' },
  LAND: { label: 'Teren', color: 'var(--chart-4)' },
  COMMERCIAL: { label: 'Comercial', color: 'var(--chart-5)' },
}

const PIE_COLORS = [
  'oklch(0.527 0.14 160)',
  'oklch(0.65 0.17 140)',
  'oklch(0.75 0.12 85)',
  'oklch(0.60 0.15 25)',
  'oklch(0.55 0.10 290)',
]

function StatPill({
  icon: Icon,
  label,
  value,
  description,
}: {
  icon: React.ElementType
  label: string
  value: string
  description: string
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-accent">
        <Icon className="h-5 w-5 text-primary" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground truncate">{label}</p>
        <p className="text-lg font-semibold tabular-nums tracking-tight truncate">{value}</p>
        <p className="text-[11px] text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}

export function MarketAnalytics() {
  const { data: marketData, isLoading } = useMarketData()
  const { data: properties } = useProperties({}, { allPages: true })

  const priceTrendData = useMemo(() => {
    if (!marketData?.length) return []
    const byWeek: Record<string, { week: string; avgPriceSqm: number }> = {}
    for (const d of marketData) {
      const weekBucket = byWeek[d.week] ?? { week: d.week, avgPriceSqm: 0 }
      byWeek[d.week] = weekBucket
      weekBucket.avgPriceSqm += d.avgPriceSqm
    }
    const entries = Object.values(byWeek)
    const counts: Record<string, number> = {}
    for (const d of marketData) {
      counts[d.week] = (counts[d.week] || 0) + 1
    }
    return entries
      .map((e) => ({
        week: e.week.slice(5),
        avgPriceSqm: Math.round(e.avgPriceSqm / (counts[e.week] || 1)),
      }))
      .sort((a, b) => a.week.localeCompare(b.week))
  }, [marketData])

  const listingSoldData = useMemo(() => {
    if (!marketData?.length) return []
    const byZone: Record<string, { zone: string; totalListed: number; soldCount: number }> = {}
    for (const d of marketData) {
      const zoneBucket = byZone[d.zone] ?? { zone: d.zone, totalListed: 0, soldCount: 0 }
      byZone[d.zone] = zoneBucket
      zoneBucket.totalListed += d.totalListed
      zoneBucket.soldCount += d.soldCount
    }
    return Object.values(byZone).sort((a, b) => b.totalListed - a.totalListed).slice(0, 8)
  }, [marketData])

  const realProperties = useMemo(
    () => (properties ?? []).filter((p) => !p.isDemo),
    [properties],
  )
  const demoCount = (properties?.length ?? 0) - realProperties.length

  const typeDistribution = useMemo(() => {
    if (!realProperties.length) return []
    const byType: Record<string, number> = {}
    for (const p of realProperties) {
      const label = propertyTypeLabel(p.type)
      byType[label] = (byType[label] || 0) + 1
    }
    return Object.entries(byType).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  }, [realProperties])

  const platformMedian = useMemo(
    () => computePlatformMedianPricePerSqm(properties ?? []),
    [properties],
  )
  const zonesWithRealListings = useMemo(
    () => new Set(realProperties.map((p) => p.zone)).size,
    [realProperties],
  )

  if (isLoading) {
    return (
      <section id="analiza" className="py-16 scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Skeleton className="h-8 w-64 mb-8" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-lg" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Skeleton className="h-80 rounded-lg" />
            <Skeleton className="h-80 rounded-lg" />
          </div>
        </div>
      </section>
    )
  }

  return (
    <section id="analiza" className="py-16 scroll-mt-20 relative overflow-hidden">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-100px' }}
          transition={{ duration: 0.5 }}
        >
          <div className="mb-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Analiză de piață</h2>
              <p className="text-muted-foreground mt-2">Indicatori calculați din anunțurile platformei. Sunt orientativi și nu înlocuiesc o evaluare sau o sursă oficială de piață.</p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md border border-border bg-card text-muted-foreground shrink-0">
              <Clock className="h-3.5 w-3.5" />
              Perioadă: datele disponibile în platformă
            </span>
          </div>

          <hr className="section-divider mb-8" />

          {/* Rounded stat pills with icons and trend arrows */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <StatPill
              icon={DollarSign}
              label="Mediană €/m² · vânzare"
              value={platformMedian.median !== null ? `${Math.round(platformMedian.median).toLocaleString('ro-RO')} €/m²` : 'Eșantion insuficient'}
              description={`Calculată din anunțuri reale, n=${platformMedian.sample}`}
            />
            <StatPill
              icon={TrendingUp}
              label="Anunțuri reale"
              value={realProperties.length.toLocaleString('ro-RO')}
              description={demoCount > 0 ? `${demoCount} anunțuri demo excluse din calcule` : 'Fără anunțuri demo în eșantion'}
            />
            <StatPill
              icon={BarChart3}
              label="Zone cu anunțuri reale"
              value={zonesWithRealListings.toLocaleString('ro-RO')}
              description="Zone prezente în anunțurile reale încărcate"
            />
            <StatPill
              icon={PieChartIcon}
              label="Tip frecvent"
              value={typeDistribution[0]?.name || '—'}
              description={`${typeDistribution[0]?.value || 0} anunțuri reale`}
            />
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Area chart - Price trend */}
            <Card className="py-0 gap-0 rounded-lg overflow-hidden relative">
              <CardHeader className="pb-2 relative z-10">
                <CardTitle className="text-base">Evoluție preț mediu/m²</CardTitle>
                <CardDescription>Serie săptămânală din baza de date a platformei; fără date, graficul rămâne gol</CardDescription>
              </CardHeader>
              <CardContent className="pb-6 relative z-10">
                {priceTrendData.length > 0 ? (
                  <ChartContainer config={priceTrendConfig} className="h-[280px] w-full">
                    <AreaChart data={priceTrendData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="week" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis tickLine={false} axisLine={false} fontSize={12} tickFormatter={(v) => `${v}€`} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Area
                        type="monotone"
                        dataKey="avgPriceSqm"
                        stroke="var(--color-avgPriceSqm)"
                        fill="var(--color-avgPriceSqm)"
                        fillOpacity={0.15}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ChartContainer>
                ) : (
                  <div className="flex items-center justify-center h-[280px] text-muted-foreground text-sm">
                    Nu sunt date săptămânale disponibile — nu completăm cu valori inventate
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Bar chart - Listed vs Sold */}
            <Card className="py-0 gap-0 rounded-lg overflow-hidden relative">
              <CardHeader className="pb-2 relative z-10">
                <CardTitle className="text-base">Listate vs. vândute</CardTitle>
                <CardDescription>Din seriile săptămânale ale platformei, pe zone; fără date, graficul rămâne gol</CardDescription>
              </CardHeader>
              <CardContent className="pb-6 relative z-10">
                {listingSoldData.length > 0 ? (
                  <ChartContainer config={listingSoldConfig} className="h-[280px] w-full">
                    <BarChart data={listingSoldData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="zone" tickLine={false} axisLine={false} fontSize={11} angle={-20} textAnchor="end" height={60} />
                      <YAxis tickLine={false} axisLine={false} fontSize={12} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <ChartLegend content={<ChartLegendContent />} />
                      <Bar dataKey="totalListed" fill="var(--color-totalListed)" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="soldCount" fill="var(--color-soldCount)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ChartContainer>
                ) : (
                  <div className="flex items-center justify-center h-[280px] text-muted-foreground text-sm">
                    Nu sunt date săptămânale disponibile — nu completăm cu valori inventate
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Pie chart - Type distribution */}
            {typeDistribution.length > 0 && (
              <Card className="py-0 gap-0 lg:col-span-2 rounded-lg overflow-hidden relative">
                <CardHeader className="pb-2 relative z-10">
                  <CardTitle className="text-base">Distribuția pe tip de proprietate</CardTitle>
                  <CardDescription>Proporția fiecărui tip între anunțurile încărcate</CardDescription>
                </CardHeader>
                <CardContent className="pb-6 relative z-10">
                  <ChartContainer config={typeConfig} className="h-[320px] w-full max-w-md mx-auto">
                    <PieChart>
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Pie
                        data={typeDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={100}
                        paddingAngle={3}
                        dataKey="value"
                        nameKey="name"
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                        labelLine={true}
                      >
                        {typeDistribution.map((_, index) => (
                          <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <ChartLegend content={<ChartLegendContent nameKey="name" />} />
                    </PieChart>
                  </ChartContainer>
                </CardContent>
              </Card>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  )
}