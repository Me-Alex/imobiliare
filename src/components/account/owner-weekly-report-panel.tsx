'use client'

import { useMemo, useState } from 'react'
import { CalendarRange, Copy, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { PropertyMetric } from '@/lib/transaction-workspace'
import type { ListingFeedbackAggregate } from '@/lib/viewing-feedback'
import {
  buildOwnerWeeklyReport,
  ownerWeeklyReportMailto,
  ownerWeeklyReportText,
  OWNER_WEEKLY_HONESTY,
  type OwnerWeeklyAppointmentRow,
  type OwnerWeeklyPriceContext,
} from '@/lib/owner-weekly-report'

/**
 * Owner weekly report (Phase 113): computed on visit from the rows the
 * dashboard already loaded. Copy, or mailto: addressed to the owner
 * themselves — nothing is scheduled or sent by HQS.
 */
export function OwnerWeeklyReportPanel({
  propertyId, propertyTitle, currency, metrics, appointments, feedback, price, ownEmail, isDemo,
}: {
  propertyId: string
  propertyTitle: string
  currency?: string | null
  metrics: PropertyMetric[]
  appointments: OwnerWeeklyAppointmentRow[]
  feedback: ListingFeedbackAggregate
  price: OwnerWeeklyPriceContext
  ownEmail?: string | null
  isDemo: boolean
}) {
  const [copied, setCopied] = useState(false)
  const report = useMemo(
    () => buildOwnerWeeklyReport({
      propertyId, propertyTitle, currency, metrics, appointments, feedback, price,
    }),
    [propertyId, propertyTitle, currency, metrics, appointments, feedback, price],
  )
  const text = useMemo(() => ownerWeeklyReportText(report), [report])
  const mailto = ownEmail ? ownerWeeklyReportMailto(report, ownEmail) : null

  if (isDemo) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarRange className="h-4 w-4 text-primary" aria-hidden="true" /> Raport săptămânal
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-6 text-muted-foreground">
            Anunț suspect demo: nu generăm un raport săptămânal din datele lui.
          </p>
        </CardContent>
      </Card>
    )
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast.success('Raportul a fost copiat.')
    } catch {
      toast.error('Copierea nu a reușit în acest browser; selectează textul manual.')
    }
  }

  return (
    <Card id="owner-weekly-report" className="scroll-mt-36">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarRange className="h-4 w-4 text-primary" aria-hidden="true" /> Raport săptămânal
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm leading-6 text-muted-foreground">{OWNER_WEEKLY_HONESTY}</p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y py-4 text-sm tabular-nums lg:grid-cols-4">
          <div><dt className="text-muted-foreground">Vizualizări (7 zile)</dt><dd className="mt-1 text-xl font-semibold">{report.current.views}</dd><dd className="text-xs text-muted-foreground">anterior: {report.previous.views}</dd></div>
          <div><dt className="text-muted-foreground">Cereri / lead-uri înregistrate</dt><dd className="mt-1 text-xl font-semibold">{report.current.inquiries}</dd><dd className="text-xs text-muted-foreground">anterior: {report.previous.inquiries}</dd></div>
          <div><dt className="text-muted-foreground">Vizionări finalizate</dt><dd className="mt-1 text-xl font-semibold">{report.viewingsHeld}</dd><dd className="text-xs text-muted-foreground">{report.upcomingConfirmed} confirmate în următoarele 7 zile</dd></div>
          <div><dt className="text-muted-foreground">Feedback (total)</dt><dd className="mt-1 text-xl font-semibold">n={report.feedback.responses}</dd><dd className="text-xs text-muted-foreground">{report.feedback.averageRating !== null ? `${report.feedback.averageRating.toFixed(1)}/5 din n=${report.feedback.ratedCount}` : 'fără evaluări numerice'}</dd></div>
        </dl>
        <p className="text-sm leading-6">
          {report.price.hasComparison && report.price.marketMedian !== null
            ? <>Context de preț: mediana comparabilelor {Math.round(report.price.marketMedian).toLocaleString('ro-RO')} {report.currency}/m² (n={report.price.comparableCount}){report.price.differencePercent !== null ? `; anunțul tău este la ${report.price.differencePercent > 0 ? '+' : ''}${report.price.differencePercent.toFixed(1)}% față de mediană` : ''}.</>
            : <>Context de preț: date insuficiente (n={report.price.comparableCount} comparabile, necesar n≥3) — fără referință inventată.</>}
        </p>
        {report.recordingPartial && (
          <p className="text-xs leading-5 text-muted-foreground">
            Contorizarea zilnică începe la {report.earliestRecordedDate ?? 'o dată neînregistrată'}; zilele dinaintea ei nu sunt zero dovedit, iar comparația poate fi parțială.
          </p>
        )}
        <details>
          <summary className="min-h-11 cursor-pointer text-sm font-medium">Vezi textul complet al raportului</summary>
          <pre className="mt-2 whitespace-pre-wrap border-y py-3 font-sans text-sm leading-relaxed">{text}</pre>
        </details>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => void copy()}>
            <Copy className="size-4" aria-hidden="true" />{copied ? 'Copiat' : 'Copiază raportul'}
          </Button>
          {mailto && (
            <Button asChild variant="outline" className="min-h-11 gap-2">
              <a href={mailto}><Mail className="size-4" aria-hidden="true" />Trimite-ți-l pe email (clientul tău)</a>
            </Button>
          )}
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          Butonul de email deschide clientul tău de email, adresat ție ({ownEmail ?? 'adresa contului'}); tu apeși „trimite”. HQS nu trimite și nu programează nimic.
        </p>
      </CardContent>
    </Card>
  )
}
