'use client'

import { useEffect, useMemo, useState } from 'react'
import { Loader2, TrendingUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  buildFunnel,
  buildPerformanceSeries,
  buildPricePositionSeries,
  compareWindows,
  computeZoneMedian,
  INSIGHT_WINDOWS,
  isDemoSubject,
  type InsightWindow,
} from '@/lib/owner-insights'
import { PRICE_HISTORY_SOURCE_LABELS } from '@/lib/price-history'
import {
  fetchOwnerInsights,
  type OwnerInsightsData,
  type WorkspaceProperty,
} from '@/lib/transaction-workspace'

/**
 * Owner insights (Phase 16): performance + price position over time for
 * the selected listing. All figures come from lib/owner-insights over
 * recorded metrics/history; every chart states its window, sample size
 * and bounds, and insufficient data renders as an explicit state.
 */

const METRIC_LABELS = {
  views: 'Vizualizări',
  favorites: 'Favorite nete',
  inquiries: 'Cereri',
  viewings: 'Vizionări programate',
} as const

function formatDay(date: string): string {
  return new Intl.DateTimeFormat('ro-RO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date.slice(0, 10)}T00:00:00Z`),
  )
}

function formatMoney(value: number, currency: string): string {
  return new Intl.NumberFormat('ro-RO', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)
}

function signedPercent(value: number | null): string {
  if (value === null) return 'fără bază de comparație'
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`
}

export function OwnerInsightsPanel({ property }: { property: WorkspaceProperty }) {
  const [data, setData] = useState<OwnerInsightsData | null>(null)
  const [error, setError] = useState('')
  const [windowDays, setWindowDays] = useState<InsightWindow>(30)
  const demo = isDemoSubject(property)

  useEffect(() => {
    if (demo) return
    let cancelled = false
    setData(null)
    setError('')
    fetchOwnerInsights(property)
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Statisticile nu au putut fi încărcate.')
        }
      })
    return () => {
      cancelled = true
    }
    // Refetch only when the selected listing changes; property fields are
    // read at fetch time from the snapshot row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [property.id, demo])

  const derived = useMemo(() => {
    if (!data) return null
    const series = buildPerformanceSeries(data.metrics, property.id, windowDays)
    const comparison = compareWindows(data.metrics, property.id, windowDays)
    const funnel = buildFunnel(series.totals)
    const zone = computeZoneMedian(property, data.comparables)
    const priceSeries = data.priceHistory
      ? buildPricePositionSeries(data.priceHistory, property, zone, data.priceHistoryLimit)
      : null
    return { series, comparison, funnel, zone, priceSeries }
    // property identity fields are stable per selected id in the snapshot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, property.id, windowDays])

  const currency = property.currency || 'EUR'

  return (
    <Card id="owner-insights" className="scroll-mt-36">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-4 w-4 text-primary" /> Evoluție în timp
          </CardTitle>
          {!demo && (
            <div className="flex gap-1" role="group" aria-label="Fereastră de timp">
              {INSIGHT_WINDOWS.map((days) => (
                <Button
                  key={days}
                  size="sm"
                  variant={windowDays === days ? 'default' : 'outline'}
                  aria-pressed={windowDays === days}
                  onClick={() => setWindowDays(days)}
                >
                  {days} zile
                </Button>
              ))}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {demo ? (
          <p className="text-sm leading-6 text-muted-foreground">
            Anunțul pare date demonstrative (demo), deci nu afișăm statistici de performanță sau
            poziționare de preț pentru el și nu îl includem în medianele de zonă.
          </p>
        ) : error ? (
          <p className="text-sm leading-6 text-muted-foreground">
            Statisticile în timp nu sunt disponibile acum: {error}
          </p>
        ) : !data || !derived ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Se încarcă evoluția…
          </p>
        ) : (
          <>
            <PerformanceSection data={data} derived={derived} />
            <PricePositionSection
              data={data}
              derived={derived}
              currency={currency}
              zoneLabel={[property.zone, property.city].filter(Boolean).join(', ')}
            />
          </>
        )}
      </CardContent>
    </Card>
  )
}

interface Derived {
  series: ReturnType<typeof buildPerformanceSeries>
  comparison: ReturnType<typeof compareWindows>
  funnel: ReturnType<typeof buildFunnel>
  zone: ReturnType<typeof computeZoneMedian>
  priceSeries: ReturnType<typeof buildPricePositionSeries> | null
}

function PerformanceSection({ data, derived }: { data: OwnerInsightsData; derived: Derived }) {
  const { series, comparison, funnel } = derived
  const maxViews = Math.max(1, ...series.days.map((day) => day.views))
  const maxDemand = Math.max(1, ...series.days.map((day) => day.inquiries + day.viewings))
  const width = 720
  const height = 180
  const barWidth = width / series.days.length
  const demandPoints = series.days
    .map((day, index) => {
      const x = (index + 0.5) * barWidth
      const y = height - ((day.inquiries + day.viewings) / maxDemand) * (height - 16) - 4
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  const hasAny = series.totals.views + series.totals.favorites + series.totals.inquiries + series.totals.viewings > 0

  return (
    <section aria-label="Performanță în timp">
      <p className="text-sm leading-6 text-muted-foreground">
        {formatDay(series.startDate)} – {formatDay(series.endDate)} ({series.windowDays} zile) ·{' '}
        {series.recordedDays} zile cu rânduri înregistrate din {series.windowDays}.{' '}
        {data.earliestMetricDate
          ? `Primul rând de statistici înregistrat pentru acest anunț: ${formatDay(data.earliestMetricDate)}; înainte de înregistrare nu există istoric — nu presupunem valori.`
          : 'Nu există niciun rând de statistici înregistrat pentru acest anunț.'}
      </p>

      {!hasAny ? (
        <p className="mt-3 border-y py-4 text-sm text-muted-foreground">
          Niciun eveniment înregistrat în această fereastră (0 vizualizări, favorite, cereri și
          vizionări programate). Graficul apare după primul eveniment înregistrat.
        </p>
      ) : (
        <>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="mt-4 h-44 w-full"
            role="img"
            aria-label={`Vizualizări zilnice între ${formatDay(series.startDate)} și ${formatDay(series.endDate)}, maxim ${maxViews} pe zi; linia arată cereri plus vizionări programate, maxim ${maxDemand} pe zi.`}
          >
            {series.days.map((day, index) => {
              const barHeight = (day.views / maxViews) * (height - 16)
              return (
                <rect
                  key={day.date}
                  x={index * barWidth + barWidth * 0.15}
                  y={height - barHeight}
                  width={Math.max(1, barWidth * 0.7)}
                  height={barHeight}
                  className="fill-primary/35"
                >
                  <title>{`${formatDay(day.date)}: ${day.views} vizualizări, ${day.inquiries} cereri, ${day.viewings} vizionări programate`}</title>
                </rect>
              )
            })}
            <polyline points={demandPoints} fill="none" strokeWidth="2" className="stroke-primary" />
          </svg>
          <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            <span>{formatDay(series.startDate)}</span>
            <span>Bare: vizualizări (max {maxViews}/zi) · Linie: cereri + vizionări programate (max {maxDemand}/zi, scară separată)</span>
            <span>{formatDay(series.endDate)}</span>
          </div>
        </>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 border-y py-4 lg:grid-cols-4">
        {(Object.keys(METRIC_LABELS) as Array<keyof typeof METRIC_LABELS>).map((key) => (
          <div key={key}>
            <dt className="text-sm font-medium">{METRIC_LABELS[key]}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{series.totals[key]}</dd>
            <dd className="mt-1 text-xs leading-5 text-muted-foreground">
              față de {formatDay(comparison.previousStartDate)} – {formatDay(comparison.previousEndDate)}:{' '}
              {comparison.previous[key]} ({signedPercent(comparison.deltaPercent[key])})
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 grid gap-4 text-sm leading-6 lg:grid-cols-2">
        <div>
          <h3 className="font-medium">Rapoarte în fereastră</h3>
          <ul className="mt-1 space-y-1 text-muted-foreground">
            {funnel.slice(1).map((step, index) => (
              <li key={step.key}>
                {METRIC_LABELS[step.key]} / {METRIC_LABELS[funnel[index]?.key ?? 'views']}:{' '}
                <span className="font-medium text-foreground tabular-nums">
                  {step.rateFromPrevious === null ? 'nedefinit (numitor 0)' : `${step.rateFromPrevious.toFixed(1)}%`}
                </span>{' '}
                ({step.value} din {funnel[index]?.value ?? 0})
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">
            Rapoarte pe aceeași fereastră, nu cohortă urmărită: o vizionare din această perioadă
            poate veni dintr-o vizualizare mai veche.
          </p>
        </div>
        <div>
          <h3 className="font-medium">Repere înregistrate</h3>
          <ul className="mt-1 space-y-1 text-muted-foreground">
            <li>
              Prima cerere înregistrată:{' '}
              <span className="font-medium text-foreground">
                {data.firstInquiryDate ? formatDay(data.firstInquiryDate) : 'niciuna înregistrată'}
              </span>
            </li>
            <li>
              Prima vizionare programată înregistrată:{' '}
              <span className="font-medium text-foreground">
                {data.firstViewingDate ? formatDay(data.firstViewingDate) : 'niciuna înregistrată'}
              </span>
            </li>
            <li>
              Ziua cu cele mai multe vizualizări în fereastră:{' '}
              <span className="font-medium text-foreground">
                {series.peakDay ? `${formatDay(series.peakDay.date)} (${series.peakDay.views})` : '—'}
              </span>
            </li>
          </ul>
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Definiții: vizualizări = vizitatori unici înregistrați pe zi, doar cât anunțul e publicat;
        favorite = adăugări nete (retragerea scade); cereri = solicitări create; vizionări
        programate = programări create în ziua respectivă, nu vizionări ținute. Zilele fără rând
        înseamnă zero evenimente înregistrate, în limitele de mai sus.
      </p>

      <details className="mt-3 border-t pt-3">
        <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Vezi valorile pe zile
        </summary>
        <div className="mt-3 max-h-72 overflow-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <caption className="sr-only">Statistici zilnice înregistrate</caption>
            <thead>
              <tr className="border-b">
                <th scope="col" className="py-2">Data</th>
                <th scope="col" className="py-2 text-right">Vizualizări</th>
                <th scope="col" className="py-2 text-right">Favorite nete</th>
                <th scope="col" className="py-2 text-right">Cereri</th>
                <th scope="col" className="py-2 text-right">Vizionări programate</th>
              </tr>
            </thead>
            <tbody>
              {series.days.map((day) => (
                <tr key={day.date} className="border-b last:border-0">
                  <th scope="row" className="py-1.5 font-normal">{formatDay(day.date)}{day.recorded ? '' : ' (fără rând)'}</th>
                  <td className="text-right">{day.views}</td>
                  <td className="text-right">{day.favorites}</td>
                  <td className="text-right">{day.inquiries}</td>
                  <td className="text-right">{day.viewings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

function PricePositionSection({
  data,
  derived,
  currency,
  zoneLabel,
}: {
  data: OwnerInsightsData
  derived: Derived
  currency: string
  zoneLabel: string
}) {
  const { zone, priceSeries } = derived
  const truncatedComparables =
    data.comparableTotal !== null && data.comparableTotal > data.comparables.length

  return (
    <section aria-label="Poziția prețului în timp" className="border-t pt-5">
      <h3 className="font-medium">Prețul tău / m² în timp, față de mediana zonei de azi</h3>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        Mediana de azi{zoneLabel ? ` (${zoneLabel})` : ''}:{' '}
        {zone.medianPerSqm === null ? (
          <>neafișată — sunt {zone.n} anunțuri comparabile publicate utilizabile, sub pragul n≥3</>
        ) : (
          <>
            <span className="font-medium text-foreground tabular-nums">
              {formatMoney(zone.medianPerSqm, currency)}/m²
            </span>{' '}
            din n={zone.n} anunțuri comparabile publicate (aceeași zonă, oraș, tip, tranzacție și
            monedă), interval {formatMoney(zone.minPerSqm ?? 0, currency)} –{' '}
            {formatMoney(zone.maxPerSqm ?? 0, currency)}/m²
            {zone.q1PerSqm !== null && zone.q3PerSqm !== null
              ? `, Q1–Q3 ${formatMoney(zone.q1PerSqm, currency)} – ${formatMoney(zone.q3PerSqm, currency)}/m²`
              : ', Q1–Q3 necesită n≥4'}
          </>
        )}
        {zone.demoExcluded > 0 && <> · {zone.demoExcluded} anunțuri suspecte demo excluse</>}
        {truncatedComparables && (
          <> · citire mărginită la {data.comparables.length} din {data.comparableTotal} comparabile</>
        )}
        .
      </p>

      {data.priceHistory === null || priceSeries === null ? (
        <p className="mt-3 border-y py-4 text-sm text-muted-foreground">
          Istoricul de preț nu este disponibil (înregistrarea nu este activă sau nu a putut fi
          citită), deci nu desenăm o evoluție a prețului.
        </p>
      ) : priceSeries.points.length === 0 ? (
        <p className="mt-3 border-y py-4 text-sm text-muted-foreground">
          Nu există puncte de preț înregistrate utilizabile (lipsește suprafața sau istoricul e
          gol), deci nu desenăm o evoluție a prețului.
        </p>
      ) : (
        <PriceChart priceSeries={priceSeries} zone={zone} currency={currency} />
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Linia de referință este mediana de azi, nu o mediană istorică: prețurile vechi ale
        comparabilelor nu pot fi reconstruite credibil (rândurile inițiale sunt linii de bază),
        deci nu inventăm una. Punctele tale sunt doar schimbările înregistrate
        {priceSeries?.recordingSince
          ? `, cu linia de bază din ${formatDay(priceSeries.recordingSince)}; înainte de înregistrare prețul nu este cunoscut`
          : ''}
        {priceSeries?.possiblyTruncated
          ? `; citirea e mărginită la cele mai recente ${data.priceHistoryLimit} înregistrări și pot exista unele mai vechi`
          : ''}
        {priceSeries && priceSeries.otherCurrencyExcluded > 0
          ? `; ${priceSeries.otherCurrencyExcluded} înregistrări în altă monedă sunt excluse, fără conversie`
          : ''}
        . €/m² folosește suprafața curentă (istoricul suprafeței nu e înregistrat). Prețuri
        cerute, nu de tranzacție; nu e raport de evaluare ANEVAR.
      </p>
    </section>
  )
}

function PriceChart({
  priceSeries,
  zone,
  currency,
}: {
  priceSeries: NonNullable<Derived['priceSeries']>
  zone: Derived['zone']
  currency: string
}) {
  const points = priceSeries.points
  const width = 720
  const height = 180
  const pad = 12
  const times = points.map((point) => Date.parse(point.changedAt))
  const minTime = Math.min(...times)
  const maxTime = Math.max(...times, minTime + 1)
  const values = points.map((point) => point.pricePerSqm)
  if (zone.medianPerSqm !== null) values.push(zone.medianPerSqm)
  const minValue = Math.min(...values)
  const maxValue = Math.max(...values)
  const span = maxValue - minValue || Math.max(1, maxValue * 0.1)
  const x = (time: number) =>
    points.length === 1 ? width / 2 : pad + ((time - minTime) / (maxTime - minTime)) * (width - pad * 2)
  const y = (value: number) => height - pad - ((value - (minValue - span * 0.1)) / (span * 1.2)) * (height - pad * 2)
  // Step line: price holds until the next recorded change.
  const stepPath = points
    .map((point, index) => {
      const px = x(Date.parse(point.changedAt)).toFixed(1)
      const py = y(point.pricePerSqm).toFixed(1)
      if (index === 0) return `M ${px} ${py}`
      const prevY = y(points[index - 1]?.pricePerSqm ?? point.pricePerSqm).toFixed(1)
      return `L ${px} ${prevY} L ${px} ${py}`
    })
    .join(' ')

  return (
    <>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-4 h-44 w-full"
        role="img"
        aria-label={`Preț pe metru pătrat înregistrat între ${formatDay(points[0]?.changedAt ?? '')} și ${formatDay(points[points.length - 1]?.changedAt ?? '')}, ${points.length} puncte${zone.medianPerSqm !== null ? `, mediana zonei de azi ${formatMoney(zone.medianPerSqm, currency)} pe metru pătrat, n=${zone.n}` : ', fără mediană de zonă'}.`}
      >
        {zone.medianPerSqm !== null && (
          <line
            x1={pad}
            x2={width - pad}
            y1={y(zone.medianPerSqm)}
            y2={y(zone.medianPerSqm)}
            strokeDasharray="6 4"
            strokeWidth="1.5"
            className="stroke-muted-foreground"
          />
        )}
        {points.length > 1 && <path d={stepPath} fill="none" strokeWidth="2" className="stroke-primary" />}
        {points.map((point, index) => (
          <circle
            key={`${point.changedAt}-${index}`}
            cx={x(Date.parse(point.changedAt))}
            cy={y(point.pricePerSqm)}
            r="4"
            className="fill-primary"
          >
            <title>{`${formatDay(point.changedAt)}: ${formatMoney(point.price, currency)} (${formatMoney(point.pricePerSqm, currency)}/m²)`}</title>
          </circle>
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{formatDay(points[0]?.changedAt ?? '')}</span>
        <span>
          {points.length} {points.length === 1 ? 'punct înregistrat (doar linia de bază — nicio schimbare înregistrată)' : 'puncte înregistrate'}
          {zone.medianPerSqm !== null && ` · linie punctată: mediana de azi, n=${zone.n}`}
        </span>
        <span>{formatDay(points[points.length - 1]?.changedAt ?? '')}</span>
      </div>
      <details className="mt-3 border-t pt-3">
        <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Vezi punctele de preț înregistrate
        </summary>
        <table className="mt-3 w-full text-left text-sm tabular-nums">
          <caption className="sr-only">Puncte de preț înregistrate și diferența față de mediana de azi</caption>
          <thead>
            <tr className="border-b">
              <th scope="col" className="py-2">Data</th>
              <th scope="col" className="py-2 text-right">Preț</th>
              <th scope="col" className="py-2 text-right">Preț/m²</th>
              <th scope="col" className="py-2 text-right">Față de mediana de azi</th>
              <th scope="col" className="py-2 text-right">Sursă</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((point, index) => (
              <tr key={`${point.changedAt}-${index}`} className="border-b last:border-0">
                <th scope="row" className="py-1.5 font-normal">{formatDay(point.changedAt)}</th>
                <td className="text-right">{formatMoney(point.price, currency)}</td>
                <td className="text-right">{formatMoney(point.pricePerSqm, currency)}</td>
                <td className="text-right">
                  {point.diffVsMedianPercent === null ? '— (n<3)' : signedPercent(point.diffVsMedianPercent)}
                </td>
                <td className="text-right text-muted-foreground">{PRICE_HISTORY_SOURCE_LABELS[point.source]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}
