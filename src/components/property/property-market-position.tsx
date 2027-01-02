'use client'

import { useMemo } from 'react'
import {
  Activity,
  ArrowUpRight,
  BadgeDollarSign,
  BarChart3,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useMarketData, useZones } from '@/hooks/use-properties'
import { computeMarketPosition, formatListingPricePerSqm } from '@/lib/property-insights'
import { formatPrice } from '@/lib/utils'
import type { Property } from '@/lib/types'

interface PropertyMarketPositionProps {
  property: Property
  peerProperties?: Property[]
  onOpenMarketAnalysis: () => void
  onOpenValuation: () => void
  onAskAi?: (prompt: string) => void
  embedded?: boolean
}

export function PropertyMarketPosition({
  property,
  peerProperties = [],
  onOpenMarketAnalysis,
  onOpenValuation,
  onAskAi,
  embedded = false,
}: PropertyMarketPositionProps) {
  const { data: zones = [] } = useZones()
  const { data: marketData = [] } = useMarketData()

  const insight = useMemo(
    () => computeMarketPosition(property, zones, marketData, peerProperties),
    [marketData, peerProperties, property, zones],
  )

  const listingSqmFormatted = formatListingPricePerSqm(property)
  const benchmarkSqmFormatted =
    insight.benchmarkPricePerSqm !== null
      ? insight.isRental
        ? `${new Intl.NumberFormat('ro-RO', {
            style: 'currency',
            currency: property.currency || 'EUR',
            minimumFractionDigits: insight.benchmarkPricePerSqm % 1 === 0 ? 0 : 1,
            maximumFractionDigits: 1,
          }).format(insight.benchmarkPricePerSqm)}/m² · lună`
        : `${formatPrice(Math.round(insight.benchmarkPricePerSqm), property.currency)}/m²`
      : 'În actualizare'

  const toneBadgeClasses =
    insight.positioningTone === 'under'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : insight.positioningTone === 'premium'
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
        : 'border-primary/25 bg-primary/10 text-primary'

  // Marker position on a -25% .. +25% visual gauge
  const clampedGaugePercent =
    insight.deltaPercent !== null
      ? Math.min(92, Math.max(8, 50 + (insight.deltaPercent / 25) * 42))
      : 50

  return (
    <div className={embedded ? '' : 'rounded-2xl border bg-card p-5 shadow-xs sm:p-6'}>
      {/* Top Row: Zone & Positioning Badge */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={toneBadgeClasses}>
              {insight.positioningBadge}
            </Badge>
            {insight.demand ? (
              <Badge variant="secondary" className="gap-1 text-xs">
                <Activity className="h-3 w-3 text-primary" aria-hidden="true" />
                Cerere {insight.demand.toLocaleLowerCase('ro-RO')}
              </Badge>
            ) : null}
          </div>
          <h3 className="mt-2.5 text-lg font-semibold tracking-tight">
            Poziționare în piața din {insight.zoneName}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {insight.positioningSummary}
          </p>
        </div>

        {insight.weeklySeries.length >= 2 ? (
          <div className="shrink-0 rounded-xl border bg-muted/30 px-3.5 py-2.5 sm:text-right">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground sm:justify-end">
              {insight.trendPercent !== null && insight.trendPercent >= 0 ? (
                <TrendingUp className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              )}
              <span>Evoluție 12 săpt. ({insight.zoneName})</span>
            </div>
            <div className="mt-1 flex items-center gap-2.5 sm:justify-end">
              <Sparkline points={insight.weeklySeries.map((p) => p.value)} />
              {insight.trendPercent !== null ? (
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {insight.trendPercent > 0 ? `+${insight.trendPercent}%` : `${insight.trendPercent}%`}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* Comparison Metrics + Gauge */}
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-muted/20 p-3.5">
          <p className="text-xs text-muted-foreground">
            {insight.isRental ? 'Chirie unitară ofertă' : 'Preț unitar ofertă'}
          </p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
            {listingSqmFormatted || 'La cerere'}
          </p>
        </div>

        <div className="rounded-xl border bg-muted/20 p-3.5">
          <p className="truncate text-xs text-muted-foreground" title={insight.benchmarkLabel}>
            {insight.benchmarkLabel}
          </p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
            {benchmarkSqmFormatted}
          </p>
        </div>

        <div className="rounded-xl border bg-muted/20 p-3.5">
          {!insight.isRental && insight.estimatedMonthlyRentEur && insight.estimatedGrossYieldPercent ? (
            <>
              <p className="text-xs text-muted-foreground">Randament brut orientativ</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-primary">
                ~{insight.estimatedGrossYieldPercent}% / an
              </p>
              <p className="text-[11px] text-muted-foreground">
                Chirie est. ~{formatPrice(insight.estimatedMonthlyRentEur, property.currency)}/lună
              </p>
            </>
          ) : insight.isRental && insight.estimatedGrossYieldPercent ? (
            <>
              <p className="text-xs text-muted-foreground">Raport chirie anuală / valoare zonă</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-primary">
                ~{insight.estimatedGrossYieldPercent}% / an
              </p>
              <p className="text-[11px] text-muted-foreground">Calculat față de media zonei</p>
            </>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">Suprafață raportată</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                {property.areaSqm} m²
              </p>
            </>
          )}
        </div>
      </div>

      {/* Visual Price Gauge */}
      {insight.deltaPercent !== null ? (
        <div className="mt-5 rounded-xl border bg-muted/15 p-3.5">
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span>Sub media zonei</span>
            <span>Media pieței ({benchmarkSqmFormatted})</span>
            <span>Segment premium</span>
          </div>
          <div className="relative h-2.5 rounded-full bg-gradient-to-r from-emerald-500/35 via-primary/25 to-amber-500/35">
            <div
              className="absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground/50"
              style={{ left: '50%' }}
              aria-hidden="true"
            />
            <div
              className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-primary shadow-sm transition-all"
              style={{ left: `${clampedGaugePercent}%` }}
              aria-label={`Poziția ofertei: ${insight.positioningBadge}`}
            />
          </div>
        </div>
      ) : null}

      {/* Zone Context & Popular For */}
      {insight.zoneDescription || insight.popularFor.length > 0 ? (
        <div className="mt-4 border-t pt-4">
          {insight.zoneDescription ? (
            <p className="text-xs leading-relaxed text-muted-foreground">{insight.zoneDescription}</p>
          ) : null}
          {insight.popularFor.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-muted-foreground">Apreciată pentru:</span>
              {insight.popularFor.map((tag) => (
                <Badge key={tag} variant="secondary" className="font-normal text-xs">
                  {tag}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Footer Actions */}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4">
        <Button type="button" variant="outline" size="sm" onClick={onOpenMarketAnalysis} className="gap-1.5 text-xs">
          <BarChart3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          Analiza pieței București
          <ArrowUpRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onOpenValuation} className="gap-1.5 text-xs">
          <BadgeDollarSign className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          Evaluator AI HQS
        </Button>
        {onAskAi ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              onAskAi(
                `Compară oferta „${property.title}” (${formatPrice(property.price, property.currency)}, ${property.areaSqm} m² în ${property.zone}) cu media zonei și spune-mi la ce să fiu atent.`,
              )
            }
            className="ml-auto gap-1.5 text-xs text-primary hover:bg-primary/5 hover:text-primary"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Cere opinia consultantului AI
          </Button>
        ) : null}
      </div>
    </div>
  )
}

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null
  const width = 76
  const height = 24
  const min = Math.min(...points)
  const max = Math.max(...points)
  const range = Math.max(1, max - min)

  const coords = points
    .map((val, idx) => {
      const x = (idx / (points.length - 1)) * (width - 4) + 2
      const y = height - 3 - ((val - min) / range) * (height - 6)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="overflow-visible">
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
        className="text-primary"
      />
    </svg>
  )
}
