'use client'

import Link from 'next/link'
import {
  Euro,
  MapPin,
  Printer,
  Search,
  ArrowRight,
  Info,
  TriangleAlert,
  Download,
  FileText,
  Link2,
  Copy,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  buildValuationShareUrl,
  valuationShareSummary,
  VALUATION_SHARE_HONESTY,
} from '@/lib/valuation-share'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAppStore } from '@/store/use-app-store'
import type { ValuationFormData } from './valuation-form'
import type { ValuationResult as ValuationResultModel } from '@/lib/valuation'
import {
  buildValuationReportCsv,
  buildValuationReportText,
  valuationReportFilename,
  type ValuationReportSubject,
} from '@/lib/valuation-report'

/**
 * Comparable-based valuation result (Phase 7 slice 3). Every figure is
 * computed server-side from real listings; this component only renders
 * the sample, range and comparables it was given — including the
 * explicit insufficient-data state, which shows counts, not a number.
 */
export type ValuationResultData = ValuationResultModel & {
  catalogueSize?: number
  catalogueIsDemo?: boolean
}

interface ValuationResultProps {
  result: ValuationResultData
  formData: ValuationFormData
}

function formatEur(value: number, rent: boolean) {
  return `${value.toLocaleString('ro-RO')} EUR${rent ? '/lună' : ''}`
}

function reportSubject(formData: ValuationFormData): ValuationReportSubject {
  return {
    type: formData.type,
    transaction: formData.transaction,
    zone: formData.zone,
    sector: formData.sector || null,
    areaSqm: formData.areaSqm,
    rooms: formData.rooms,
    floor: formData.floor,
    yearBuilt: formData.yearBuilt,
    condition: formData.condition || null,
  }
}

function downloadReport(
  result: ValuationResultData,
  formData: ValuationFormData,
  extension: 'csv' | 'txt',
) {
  const subject = reportSubject(formData)
  const content =
    extension === 'csv'
      ? buildValuationReportCsv(result, subject)
      : buildValuationReportText(result, subject)
  const blob = new Blob([content], {
    type: extension === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = valuationReportFilename(result, subject, extension)
  link.click()
  URL.revokeObjectURL(url)
}

/**
 * Share actions (Phase 116), identical for estimated and
 * insufficient results: copy a link carrying inputs only (recomputed
 * on open), copy the inputs+method+n= summary, or print/save PDF via
 * the browser. No figure is ever put in the link.
 */
function ValuationShareActions({ result, formData }: ValuationResultProps) {
  const shareUrl = () => `${window.location.origin}${buildValuationShareUrl(formData)}`
  const copy = (text: string, ok: string) =>
    void navigator.clipboard.writeText(text).then(
      () => toast.success(ok),
      () => toast.error('Copierea nu a reușit în acest browser.'),
    )
  return (
    <div className="print:hidden">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Button variant="outline" className="h-11" onClick={() => copy(shareUrl(), 'Link copiat. Se recalculează la deschidere.')}>
          <Link2 className="mr-2 h-4 w-4" aria-hidden="true" />
          Copiază linkul de partajare
        </Button>
        <Button
          variant="outline" className="h-11"
          onClick={() => copy(valuationShareSummary(result, formData, shareUrl()), 'Rezumat copiat (date, metodă, n=).')}
        >
          <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
          Copiază rezumatul
        </Button>
        <Button variant="outline" className="h-11" onClick={() => window.print()}>
          <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
          Printează / salvează PDF
        </Button>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">{VALUATION_SHARE_HONESTY}</p>
    </div>
  )
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('ro-RO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

export function ValuationResult({ result, formData }: ValuationResultProps) {
  const navigateTo = useAppStore((s) => s.navigateTo)
  const rent = result.transactionKind === 'rent'

  if (result.status === 'insufficient_data') {
    return (
      <div className="animate-rise-in space-y-6">
        {/* Print-only header: the insufficient state prints/shares too,
            with inputs + method + n= and no figure (Phase 116). */}
        <div className="hidden print:block">
          <h2 className="font-display text-xl font-medium">Estimare din comparabile — date insuficiente</h2>
          <p className="mt-1 text-sm">
            {formData.type}, {formData.zone}
            {formData.sector ? `, ${formData.sector}` : ''} · {formData.areaSqm} m² ·{' '}
            {formData.rooms} camere · {formData.transaction} · metodă {result.method} ·{' '}
            calculat la {formatDate(result.computedAt)} · n={result.sample} comparabile reale.
            Nu există o cifră estimată.
          </p>
        </div>
        <div className="glass-card rounded-2xl p-6 lg:p-8">
          <div className="flex items-start gap-3">
            <TriangleAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
            <div>
              <h3 className="font-display text-lg font-medium">
                Date insuficiente pentru o estimare credibilă
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Am găsit doar {result.sample}{' '}
                {result.sample === 1 ? 'anunț comparabil real' : 'anunțuri comparabile reale'}{' '}
                pentru {formData.type.toLowerCase()} în {formData.zone} (minim 3 pentru o
                mediană). Nu afișăm o cifră inventată: când vor exista mai multe anunțuri
                reale în zonă, estimarea va apărea aici, calculată din ele.
              </p>
              {result.demoExcluded > 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {result.demoExcluded}{' '}
                  {result.demoExcluded === 1
                    ? 'anunț demonstrativ a fost exclus'
                    : 'anunțuri demonstrative au fost excluse'}{' '}
                  din calcul.
                </p>
              )}
            </div>
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/60">
                  <th className="py-2 text-left font-medium text-muted-foreground">Eșantion căutat</th>
                  <th className="py-2 text-right font-medium text-muted-foreground">Anunțuri reale</th>
                </tr>
              </thead>
              <tbody>
                {result.tierCounts.map((tier) => (
                  <tr key={tier.tier} className="border-b border-border/30 last:border-0">
                    <td className="py-2.5">{tier.label}</td>
                    <td className="py-2.5 text-right tabular-nums">{tier.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-sm text-muted-foreground">
            Următorul pas util: cere o evaluare de la un agent care cunoaște zona sau
            urmărește anunțurile similare până când eșantionul crește.
          </p>
          <div className="mt-4 flex flex-col gap-3 print:hidden sm:flex-row">
            <Button onClick={() => navigateTo('proprietati')} className="h-11">
              <Search className="mr-2 h-4 w-4" />
              Vezi anunțurile din catalog
              <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              onClick={() => downloadReport(result, formData, 'csv')}
              className="h-11"
            >
              <Download className="mr-2 h-4 w-4" />
              Descarcă raportul (CSV)
            </Button>
            <Button
              variant="outline"
              onClick={() => downloadReport(result, formData, 'txt')}
              className="h-11"
            >
              <FileText className="mr-2 h-4 w-4" />
              Descarcă raportul (text)
            </Button>
          </div>
          <div className="mt-4">
            <ValuationShareActions result={result} formData={formData} />
          </div>
        </div>
      </div>
    )
  }

  const rangeSpan = result.rangeHigh - result.rangeLow
  const positionPercent =
    rangeSpan > 0
      ? Math.min(100, Math.max(0, ((result.estimatedValue - result.rangeLow) / rangeSpan) * 100))
      : 50

  return (
    <div className="animate-rise-in space-y-6">
      {/* Print-only report header */}
      <div className="hidden print:block">
        <h2 className="font-display text-xl font-medium">Raport de estimare — HQS Imobiliare</h2>
        <p className="mt-1 text-sm">
          {formData.type}, {formData.zone}
          {formData.sector ? `, ${formData.sector}` : ''} · {formData.areaSqm} m² ·{' '}
          {formData.rooms} camere · {formData.transaction} · calculat la{' '}
          {formatDate(result.computedAt)} din anunțuri publicate pe platformă.
        </p>
      </div>

      <div className="glass-card rounded-2xl p-6 lg:p-8">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="text-xs">
            Calculat din {result.sample} anunțuri reale ({result.tierLabel})
          </Badge>
          {result.demoExcluded > 0 && (
            <Badge variant="outline" className="text-xs text-muted-foreground">
              {result.demoExcluded} demo excluse
            </Badge>
          )}
        </div>

        <div className="mb-6 text-center">
          <p className="mb-2 text-sm text-muted-foreground">
            Valoare estimată din comparabile
          </p>
          <div className="flex items-center justify-center gap-2">
            <Euro className="h-8 w-8 text-primary" />
            <span className="text-4xl font-bold tracking-tight text-primary lg:text-5xl">
              {formatEur(result.estimatedValue, rent)}
            </span>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            Mediană {result.medianPricePerSqm.toLocaleString('ro-RO')} EUR/m²
            {rent ? '/lună' : ''} × {formData.areaSqm} m² · n={result.sample}
            {result.newestComparableAt
              ? ` · cel mai recent anunț comparabil: ${formatDate(result.newestComparableAt)}`
              : ''}
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Interval{' '}
            {result.rangeBasis === 'interquartile'
              ? 'intercuartilic (mijlocul anunțurilor comparabile)'
              : 'minim–maxim al anunțurilor comparabile'}
          </p>
          <div className="relative">
            <div className="h-3 overflow-hidden rounded-full bg-muted">
              <div className="h-full w-full rounded-full bg-primary/30" />
            </div>
            <div
              className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-primary shadow-md"
              style={{ left: `${positionPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{formatEur(result.rangeLow, rent)}</span>
            <span className="font-medium text-foreground">
              {formatEur(result.estimatedValue, rent)}
            </span>
            <span>{formatEur(result.rangeHigh, rent)}</span>
          </div>
        </div>
      </div>

      {result.dispersion && result.confidenceBands && (
        <div className="glass-card rounded-2xl p-6">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">Dispersie și benzi empirice</h3>
            <Badge variant="outline" className="text-xs">
              {result.dispersion.gradeLabel} · n={result.dispersion.sample}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Gradul descrie eșantionul, nu e o probabilitate: {result.dispersion.gradeBasis}.
            {result.dispersion.iqrPricePerSqm !== null &&
            result.dispersion.relativeIqrPercent !== null
              ? ` IQR ${result.dispersion.iqrPricePerSqm.toLocaleString('ro-RO')} EUR/m² (${result.dispersion.relativeIqrPercent
                  .toFixed(1)
                  .replace('.', ',')}% din mediană), minim–maxim ${result.dispersion.minPricePerSqm.toLocaleString('ro-RO')}–${result.dispersion.maxPricePerSqm.toLocaleString('ro-RO')} EUR/m².`
              : ` Minim–maxim ${result.dispersion.minPricePerSqm.toLocaleString('ro-RO')}–${result.dispersion.maxPricePerSqm.toLocaleString('ro-RO')} EUR/m²; fără cuartile la acest n.`}
          </p>
          <div className="-mx-6 mt-4 overflow-x-auto px-6">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/60">
                  <th className="py-2 text-left font-medium text-muted-foreground">Bandă</th>
                  <th className="py-2 text-right font-medium text-muted-foreground">€/m²</th>
                  <th className="py-2 text-right font-medium text-muted-foreground">Valoare</th>
                </tr>
              </thead>
              <tbody>
                {result.confidenceBands.map((band) => (
                  <tr key={band.key} className="border-b border-border/30 last:border-0">
                    <td className="py-2.5 pr-3">
                      <span className="font-medium">{band.label}</span>
                      <span className="block text-muted-foreground">{band.coverageLabel}</span>
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {band.lowPricePerSqm.toLocaleString('ro-RO')}–
                      {band.highPricePerSqm.toLocaleString('ro-RO')}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {formatEur(band.lowValue, rent)} – {formatEur(band.highValue, rent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.outerBandUnavailableReason && (
            <p className="mt-3 text-sm text-muted-foreground">
              {result.outerBandUnavailableReason}
            </p>
          )}
          <p className="mt-3 text-sm text-muted-foreground">
            Benzile descriu unde se află anunțurile comparabile observate; nu sunt
            intervale statistice de încredere pentru această proprietate.
          </p>
        </div>
      )}

      {((result.sensitivityTable?.length ?? 0) > 0 ||
        result.sensitivity.length > 0 ||
        result.unquantifiedFactors.length > 0) && (
        <div className="glass-card rounded-2xl p-6">
          <div className="mb-3 flex items-center gap-2">
            <Info className="h-5 w-5 text-primary" />
            <h3 className="text-base font-semibold">Cum se citește estimarea</h3>
          </div>
          {result.sensitivityTable && result.sensitivityTable.length > 0 ? (
            <div className="-mx-6 overflow-x-auto px-6">
              <table className="w-full text-sm">
                <caption className="pb-2 text-left text-sm text-muted-foreground">
                  Tabel de sensibilitate: fiecare rând e un subgrup al aceluiași
                  eșantion (n={result.sample}), afișat, nu aplicat cifrei principale.
                </caption>
                <thead>
                  <tr className="border-b border-border/60">
                    <th className="py-2 text-left font-medium text-muted-foreground">Scenariu</th>
                    <th className="py-2 text-right font-medium text-muted-foreground">n</th>
                    <th className="py-2 text-right font-medium text-muted-foreground">Mediană €/m²</th>
                    <th className="py-2 text-right font-medium text-muted-foreground">Valoare implicită</th>
                    <th className="py-2 text-right font-medium text-muted-foreground">Δ față de principal</th>
                  </tr>
                </thead>
                <tbody>
                  {result.sensitivityTable.map((row) => (
                    <tr
                      key={row.key}
                      className={`border-b border-border/30 last:border-0 ${row.isHeadline ? 'font-medium' : ''}`}
                    >
                      <td className="py-2.5 pr-3">{row.scenario}</td>
                      <td className="py-2.5 text-right tabular-nums">{row.sample}</td>
                      <td className="py-2.5 text-right tabular-nums">
                        {row.medianPricePerSqm.toLocaleString('ro-RO')}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatEur(row.impliedValue, rent)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {row.isHeadline
                          ? '—'
                          : `${row.deltaValue >= 0 ? '+' : '−'}${formatEur(Math.abs(row.deltaValue), rent)}${
                              row.deltaPercent === null
                                ? ''
                                : ` (${row.deltaPercent >= 0 ? '+' : '−'}${Math.abs(row.deltaPercent)
                                    .toFixed(1)
                                    .replace('.', ',')}%)`
                            }`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : result.sensitivity.length > 0 ? (
            <ul className="space-y-2 text-sm text-muted-foreground">
              {result.sensitivity.map((line) => (
                <li key={line.label} className="flex flex-wrap justify-between gap-2">
                  <span>
                    {line.label} (n={line.sample}, mediană{' '}
                    {line.medianPricePerSqm.toLocaleString('ro-RO')} EUR/m²)
                  </span>
                  <span className="font-medium text-foreground">
                    {formatEur(line.impliedValue, rent)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {result.unquantifiedFactors.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
              {result.unquantifiedFactors.map((factor) => (
                <li key={factor}>• {factor}</li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-muted-foreground">
            Prețurile comparabilelor sunt prețuri de listare, nu prețuri de tranzacție.
            Estimarea nu înlocuiește o evaluare autorizată ANEVAR.
          </p>
        </div>
      )}

      <div className="glass-card rounded-2xl p-6">
        <h3 className="mb-1 flex items-center gap-2 text-base font-semibold">
          <MapPin className="h-5 w-5 text-primary" />
          Anunțuri comparabile reale
        </h3>
        <p className="mb-4 text-sm text-muted-foreground">
          Cele mai apropiate ca suprafață și camere, din eșantionul de {result.sample}.
        </p>
        <div className="-mx-6 overflow-x-auto px-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60">
                <th className="py-2 text-left font-medium text-muted-foreground">Anunț</th>
                <th className="py-2 text-left font-medium text-muted-foreground">Zonă</th>
                <th className="py-2 text-right font-medium text-muted-foreground">Preț</th>
                <th className="py-2 text-right font-medium text-muted-foreground">Suprafață</th>
                <th className="py-2 text-right font-medium text-muted-foreground">€/m²</th>
              </tr>
            </thead>
            <tbody>
              {result.comparables.map((prop) => (
                <tr key={prop.id} className="border-b border-border/30 last:border-0">
                  <td className="py-3 font-medium">
                    <Link
                      href={`/proprietati/${encodeURIComponent(prop.slug)}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {prop.title}
                    </Link>
                  </td>
                  <td className="py-3 text-muted-foreground">{prop.zone}</td>
                  <td className="py-3 text-right font-medium tabular-nums">
                    {formatEur(prop.price, rent)}
                  </td>
                  <td className="py-3 text-right text-muted-foreground tabular-nums">
                    {prop.areaSqm} m²
                  </td>
                  <td className="py-3 text-right font-medium tabular-nums text-primary">
                    {prop.pricePerSqm.toLocaleString('ro-RO')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-col gap-3 print:hidden sm:flex-row">
        <Button variant="outline" onClick={() => window.print()} className="h-11 flex-1">
          <Printer className="mr-2 h-4 w-4" />
          Printează raportul
        </Button>
        <Button
          variant="outline"
          onClick={() => downloadReport(result, formData, 'csv')}
          className="h-11 flex-1"
        >
          <Download className="mr-2 h-4 w-4" />
          Exportă raportul (CSV)
        </Button>
        <Button
          variant="outline"
          onClick={() => downloadReport(result, formData, 'txt')}
          className="h-11 flex-1"
        >
          <FileText className="mr-2 h-4 w-4" />
          Exportă raportul (text)
        </Button>
        <Button onClick={() => navigateTo('proprietati')} className="h-11 flex-1">
          <Search className="mr-2 h-4 w-4" />
          Vezi proprietăți similare
          <ArrowRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
      <ValuationShareActions result={result} formData={formData} />
    </div>
  )
}
