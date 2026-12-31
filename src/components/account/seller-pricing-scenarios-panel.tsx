'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import { Info, Loader2, Percent } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  computeSellerPricingScenarios,
  SELLER_SCENARIO_DEFAULT_PERCENTS,
  SELLER_SCENARIO_DISCLAIMER,
} from '@/lib/seller-pricing-scenarios'
import type { PriceHistoryEntry } from '@/lib/price-history'
import {
  fetchPropertyPriceHistory,
  type WorkspaceProperty,
} from '@/lib/transaction-workspace'
import type { ListingFeedbackAggregate } from '@/lib/viewing-feedback'

/**
 * Seller pricing scenarios (Phase 93): arithmetic at user-chosen
 * percents over the current price, with recorded-drop and viewing
 * feedback context (n= floors). Scenarios, not predictions; nothing is
 * written back — changing the price stays in the listing edit flow.
 */

function formatMoney(value: number, currency: string): string {
  return new Intl.NumberFormat('ro-RO', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value)
}

function signedPercent(value: number | null): string {
  if (value === null) return 'fără bază înregistrată'
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`
}

export function SellerPricingScenariosPanel({
  property,
  feedback,
  isDemo,
}: {
  property: WorkspaceProperty
  feedback: ListingFeedbackAggregate
  isDemo: boolean
}) {
  const uid = useId()
  const [loaded, setLoaded] = useState<{
    propertyId: string
    history: PriceHistoryEntry[] | null
  } | null>(null)
  // Undefined = still loading for the selected listing.
  const history =
    loaded && loaded.propertyId === property.id ? loaded.history : undefined
  const [percentFields, setPercentFields] = useState<string[]>(
    SELLER_SCENARIO_DEFAULT_PERCENTS.map(String),
  )

  useEffect(() => {
    if (isDemo) return
    let cancelled = false
    fetchPropertyPriceHistory(property.id)
      .then((result) => {
        if (!cancelled) setLoaded({ propertyId: property.id, history: result })
      })
      .catch(() => {
        if (!cancelled) setLoaded({ propertyId: property.id, history: null })
      })
    return () => {
      cancelled = true
    }
  }, [property.id, isDemo])

  const currency = property.currency || 'EUR'
  const currentPrice =
    property.price !== null && property.price !== undefined
      ? Number(property.price)
      : null
  const areaSqm =
    property.area_sqm !== null && property.area_sqm !== undefined
      ? Number(property.area_sqm)
      : null

  const result = useMemo(() => {
    const percents = percentFields
      .map((raw) => Number(raw.replace(',', '.')))
      .filter((value) => Number.isFinite(value))
    return computeSellerPricingScenarios({
      currentPrice: Number.isFinite(currentPrice) ? currentPrice : null,
      currency,
      areaSqm: Number.isFinite(areaSqm) ? areaSqm : null,
      percents,
      priceHistory: history ?? null,
      feedback,
    })
  }, [percentFields, currentPrice, currency, areaSqm, history, feedback])

  const context = result.context

  return (
    <Card id="seller-pricing-scenarios" className="scroll-mt-36">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Percent className="h-4 w-4 text-primary" /> Scenarii de preț (alese de tine)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          {SELLER_SCENARIO_DISCLAIMER}
        </p>

        {isDemo ? (
          <p className="text-sm text-muted-foreground">
            Anunț demonstrativ: scenariile și contextul înregistrat nu se afișează pentru
            date demo.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {percentFields.map((value, index) => (
                <div key={index}>
                  <Label htmlFor={`${uid}-pct-${index}`} className="text-sm font-medium">
                    Scenariul {index + 1} (% față de prețul actual)
                  </Label>
                  <Input
                    id={`${uid}-pct-${index}`}
                    inputMode="decimal"
                    value={value}
                    onChange={(event) =>
                      setPercentFields((prev) =>
                        prev.map((item, i) => (i === index ? event.target.value : item)),
                      )
                    }
                    className="mt-1.5 tabular-nums"
                  />
                </div>
              ))}
            </div>
            {result.rejectedPercents.length > 0 ? (
              <p className="text-sm text-amber-700 dark:text-amber-400">
                Procente respinse (în afara intervalului −50%…+50% sau duplicate):{' '}
                {result.rejectedPercents.join(', ')}.
              </p>
            ) : null}

            {result.currentPrice === null ? (
              <p className="text-sm text-muted-foreground">
                Prețul actual lipsește sau nu este valid, deci scenariile nu pot fi
                calculate.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Scenariu</th>
                      <th className="py-2 pr-3 font-medium">Preț</th>
                      <th className="py-2 pr-3 font-medium">Diferență</th>
                      <th className="py-2 pr-3 font-medium">Preț / m²</th>
                      <th className="py-2 font-medium">Față de primul preț înregistrat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.scenarios.map((scenario) => (
                      <tr key={scenario.percent} className="border-b last:border-0">
                        <td className="py-2 pr-3">{scenario.label}</td>
                        <td className="py-2 pr-3 font-semibold">
                          {formatMoney(scenario.price, currency)}
                        </td>
                        <td className="py-2 pr-3">
                          {scenario.deltaAmount === 0
                            ? '—'
                            : `${scenario.deltaAmount > 0 ? '+' : '−'}${formatMoney(Math.abs(scenario.deltaAmount), currency)}`}
                        </td>
                        <td className="py-2 pr-3">
                          {scenario.pricePerSqm === null
                            ? 'suprafață necunoscută'
                            : formatMoney(scenario.pricePerSqm, currency)}
                        </td>
                        <td className="py-2">
                          {signedPercent(scenario.vsFirstRecordedPercent)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="grid gap-3 border-t pt-3 text-sm sm:grid-cols-2">
              <div>
                <p className="font-medium">Reduceri înregistrate</p>
                {history === undefined ? (
                  <p className="mt-1 flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Se încarcă istoricul…
                  </p>
                ) : !context.historyAvailable ? (
                  <p className="mt-1 text-muted-foreground">
                    Istoricul de preț nu este disponibil (înregistrarea nu este activă),
                    deci nu afirmăm că nu au existat reduceri.
                  </p>
                ) : context.drops.length === 0 ? (
                  <p className="mt-1 text-muted-foreground">
                    Nicio reducere înregistrată (n=0 din {context.recordedChanges}{' '}
                    modificări înregistrate
                    {context.currencySwitchesExcluded > 0
                      ? `; ${context.currencySwitchesExcluded} schimbări de monedă excluse din calcul`
                      : ''}
                    ).
                  </p>
                ) : (
                  <ul className="mt-1 space-y-1 text-muted-foreground">
                    <li>
                      {context.drops.length} reduceri înregistrate; prima înregistrare:{' '}
                      {context.firstRecordedPrice !== null
                        ? formatMoney(context.firstRecordedPrice, currency)
                        : 'necunoscută'}{' '}
                      (față de ea, prețul actual este{' '}
                      {signedPercent(context.changeFromFirstRecordedPercent)}).
                    </li>
                    {context.drops.slice(0, 3).map((drop) => (
                      <li key={drop.changedAt}>
                        {new Date(drop.changedAt).toLocaleDateString('ro-RO')}:{' '}
                        {formatMoney(drop.oldPrice, drop.currency)} →{' '}
                        {formatMoney(drop.newPrice, drop.currency)} (
                        {drop.percent.toFixed(1)}%)
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="font-medium">Feedback de vizionare despre preț</p>
                {!context.feedback.sufficient ? (
                  <p className="mt-1 text-muted-foreground">
                    Date insuficiente: n={context.feedback.responses} răspunsuri, sub
                    pragul de {context.feedback.floor} — mediile și etichetele nu se
                    afișează.
                  </p>
                ) : (
                  <ul className="mt-1 space-y-1 text-muted-foreground">
                    <li>
                      n={context.feedback.responses} răspunsuri; „preț mare” ×
                      {context.feedback.priceTooHighTags}, „preț corect” ×
                      {context.feedback.priceFairTags}.
                    </li>
                    <li>
                      {context.feedback.priceValueAverage === null
                        ? `Evaluarea prețului: date insuficiente (n=${context.feedback.priceValueN}).`
                        : `Prețul raportat la ce au văzut: ${context.feedback.priceValueAverage.toFixed(1)}/5 (n=${context.feedback.priceValueN}).`}
                    </li>
                    <li>
                      Ar continua: {context.feedback.wouldProceed}; nu ar continua:{' '}
                      {context.feedback.wouldNotProceed}.
                    </li>
                  </ul>
                )}
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Scenariile nu schimbă prețul anunțului. Dacă decizi o modificare, o faci din
              editarea anunțului; ea va apărea apoi în istoricul înregistrat.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}
