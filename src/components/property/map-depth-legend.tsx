'use client'

import {
  MIN_HEAT_LISTINGS,
  type HeatMode,
  type HeatSummary,
  type RadiusBandSummary,
} from '@/lib/map-depth'
import { MIN_MEDIAN_SAMPLE } from '@/lib/zone-evidence'

/**
 * Text legend for the Phase 22 map layers. This list — not the coloured
 * shapes — is the keyboard/screen-reader alternative: every figure the
 * bands/heat layer encodes visually is repeated here with its n=.
 */

function formatPerSqm(value: number): string {
  return `${Math.round(value).toLocaleString('ro-RO')} €/m²`
}

function medianText(median: number | null, sample: number): string {
  return median !== null
    ? `mediană vânzare ${formatPerSqm(median)} (n=${sample})`
    : `eșantion insuficient pentru mediană (n=${sample}, minim ${MIN_MEDIAN_SAMPLE})`
}

export function RadiusBandsLegend({ summary }: { summary: RadiusBandSummary }) {
  return (
    <div className="border-t px-3 py-2 text-xs text-muted-foreground">
      <p className="font-medium text-foreground">
        Benzi de distanță în linie dreaptă — nu timp de drum, nu izocronă.
      </p>
      <p className="mt-0.5">
        Cercuri concentrice în jurul centrului ales; distanța ignoră străzile și traficul.
        Pentru timpul real cu mașina folosește panoul de destinație. Calculat din{' '}
        {summary.locatedReal} {summary.locatedReal === 1 ? 'anunț real' : 'anunțuri reale'} cu
        coordonate
        {summary.demoLocated > 0 &&
          `; ${summary.demoLocated} Demo excluse din cifre`}
        {summary.withoutCoordinates > 0 &&
          `; ${summary.withoutCoordinates} fără coordonate nu pot fi plasate`}
        .
      </p>
      <ul className="mt-1.5 grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
        {summary.bands.map((band) => (
          <li key={band.label} className="tabular-nums">
            <span className="font-medium text-foreground">{band.label}:</span> n={band.count}
            {band.demoCount > 0 && ` (+${band.demoCount} Demo excluse)`} ·{' '}
            {medianText(band.medianPricePerSqm, band.priceSample)}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function HeatLegend({
  summary,
  mode,
}: {
  summary: HeatSummary
  mode: HeatMode
}) {
  if (!summary.sufficient) {
    return (
      <p className="border-t px-3 py-2 text-xs text-muted-foreground" role="status">
        Hartă termică indisponibilă: doar {summary.locatedReal}{' '}
        {summary.locatedReal === 1 ? 'anunț real' : 'anunțuri reale'} cu coordonate în
        selecția curentă (minim {MIN_HEAT_LISTINGS} pentru un tipar credibil)
        {summary.demoLocated > 0 && `; ${summary.demoLocated} Demo nu sunt numărate`}. Pinii
        rămân vizibili.
      </p>
    )
  }

  const priceUnavailable = mode === 'price' && summary.pricedCells === 0
  return (
    <div className="border-t px-3 py-2 text-xs text-muted-foreground">
      <p className="font-medium text-foreground">
        {mode === 'density'
          ? 'Hartă termică: densitatea anunțurilor reale'
          : 'Hartă termică: mediana prețului de vânzare €/m²'}
      </p>
      <p className="mt-0.5">
        Celule de ~1,1 × 1,1 km din {summary.locatedReal} anunțuri reale cu coordonate (
        {summary.cells.length} {summary.cells.length === 1 ? 'celulă' : 'celule'})
        {summary.demoLocated > 0 && `; ${summary.demoLocated} Demo excluse`}
        {summary.withoutCoordinates > 0 &&
          `; ${summary.withoutCoordinates} fără coordonate nu pot fi plasate`}
        .{' '}
        {mode === 'density'
          ? `Culoarea crește cu numărul de anunțuri din celulă (maxim n=${summary.maxCount}).`
          : priceUnavailable
            ? `Nicio celulă nu are cel puțin ${MIN_MEDIAN_SAMPLE} anunțuri de vânzare în EUR, deci nu afișăm mediane — celulele gri sunt eșantion insuficient.`
            : `Culoarea crește cu mediana €/m² (${formatPerSqm(summary.minMedianPricePerSqm ?? 0)}–${formatPerSqm(summary.maxMedianPricePerSqm ?? 0)}); celulele gri au eșantion insuficient (n<${MIN_MEDIAN_SAMPLE} vânzări EUR). Chiria nu este amestecată.`}
      </p>
      <ul className="mt-1.5 grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
        {summary.cells.slice(0, 8).map((cell) => (
          <li key={cell.id} className="tabular-nums">
            Celulă {cell.center.lat.toFixed(3)}, {cell.center.lng.toFixed(3)}: n={cell.count}
            {cell.demoCount > 0 && ` (+${cell.demoCount} Demo excluse)`} ·{' '}
            {medianText(cell.medianPricePerSqm, cell.priceSample)}
          </li>
        ))}
      </ul>
      {summary.cells.length > 8 && (
        <p className="mt-1">
          …și încă {summary.cells.length - 8} celule; apasă o celulă pe hartă pentru n-ul ei.
        </p>
      )}
    </div>
  )
}
