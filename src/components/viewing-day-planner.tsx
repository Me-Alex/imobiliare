'use client'

import { useMemo } from 'react'
import { CalendarArrowDown, Printer, Route } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDateRO, getWeekdayRO } from '@/lib/utils'
import type { Vizionare } from '@/lib/types'
import { ViewingItineraryShare } from '@/components/viewing-itinerary-share'
import {
  buildViewingDayPlan,
  buildViewingIcs,
  bucharestToday,
  recordedLocation,
  SHORT_GAP_MINUTES,
  type PlannedViewing,
  type ViewingDay,
} from '@/lib/viewing-day-planner'

const km = (value: number) => value.toLocaleString('ro-RO', { maximumFractionDigits: 1 })

function flagLabels(entry: PlannedViewing): string[] {
  const labels: string[] = []
  for (const flag of entry.flags) {
    if (flag === 'overlap-previous') {
      labels.push(`Suprapunere cu vizionarea anterioară (${Math.abs(entry.gapFromPreviousMinutes ?? 0)} min)`)
    } else if (flag === 'short-gap') {
      labels.push(`Pauză scurtă: ${entry.gapFromPreviousMinutes} min (sub ${SHORT_GAP_MINUTES} min)`)
    } else if (flag === 'invalid-interval') {
      labels.push('Interval înregistrat invalid (sfârșitul nu este după început)')
    } else if (flag === 'conflicts-with-confirmed') {
      labels.push('Se suprapune cu o vizionare confirmată')
    }
    // missing-coordinates is shown via the leg line, not as an alarm.
  }
  return labels
}

function EntryLine({ entry, pending }: { entry: PlannedViewing; pending?: boolean }) {
  const { input } = entry
  const location = recordedLocation(input)
  const flags = flagLabels(entry)
  return (
    <li className="border-l-2 border-border pl-3">
      <p className="text-sm">
        <span className="font-medium tabular-nums">{input.startTime}–{input.endTime}</span>{' '}
        {input.propertyTitle}
        {input.status === 'checked_in' && <span className="text-muted-foreground"> · în desfășurare</span>}
        {pending && <span className="text-muted-foreground"> · în așteptare, neconfirmată</span>}
      </p>
      <p className="text-xs text-muted-foreground">
        {location ?? 'Adresă neînregistrată'}
        {input.staffName ? ` · Agent: ${input.staffName}` : ''}
      </p>
      {!pending && entry.gapFromPreviousMinutes !== null && entry.gapFromPreviousMinutes >= SHORT_GAP_MINUTES && (
        <p className="text-xs text-muted-foreground">Pauză de {entry.gapFromPreviousMinutes} min după vizionarea anterioară.</p>
      )}
      {!pending && entry.legFromPreviousKm !== null && (
        <p className="text-xs text-muted-foreground">
          ≈ {km(entry.legFromPreviousKm)} km în linie dreaptă de la vizionarea anterioară (distanță, nu timp de deplasare).
        </p>
      )}
      {!pending && entry.legFromPreviousKm === null && entry.gapFromPreviousMinutes !== null && (
        <p className="text-xs text-muted-foreground">Distanță necunoscută: coordonate neînregistrate pentru cel puțin una dintre proprietăți.</p>
      )}
      {flags.map((label) => (
        <p key={label} role="alert" className="text-xs font-medium text-amber-700 dark:text-amber-400">{label}</p>
      ))}
    </li>
  )
}

function DaySection({ day }: { day: ViewingDay }) {
  const byId = new Map(day.confirmed.map((entry) => [entry.input.id, entry.input.propertyTitle]))
  return (
    <section aria-label={`Plan ${day.date}`} className="border-t pt-4">
      <h3 className="text-sm font-semibold capitalize">{getWeekdayRO(day.date)}, {formatDateRO(day.date)}</h3>
      {day.confirmed.length > 0 && (
        <>
          <p className="mt-1 text-xs text-muted-foreground">Confirmate, în ordinea programată:</p>
          <ol className="mt-2 space-y-3">
            {day.confirmed.map((entry) => <EntryLine key={entry.input.id} entry={entry} />)}
          </ol>
        </>
      )}
      {day.suggestedRoute && (
        <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
          <Route aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Ordine sugerată după distanța în linie dreaptă (cel mai apropiat vecin, ≈ {km(day.suggestedRoute.totalStraightLineKm)} km total):
            {' '}{day.suggestedRoute.orderIds.map((id) => byId.get(id)).join(' → ')}.
            {day.suggestedRoute.differsFromBooked
              ? ' Diferă de ordinea programată; orele rezervate nu se schimbă automat — verifică pauzele înainte de orice reprogramare.'
              : ' Coincide cu ordinea programată.'}
            {' '}Distanță în linie dreaptă, nu timp de deplasare.
          </span>
        </p>
      )}
      {day.suggestedRouteUnavailableReason && (
        <p className="mt-3 text-xs text-muted-foreground">{day.suggestedRouteUnavailableReason}</p>
      )}
      {day.pending.length > 0 && (
        <>
          <p className="mt-4 text-xs font-medium">În așteptare — neconfirmate (nu sunt în planul confirmat):</p>
          <ol className="mt-2 space-y-3">
            {day.pending.map((entry) => <EntryLine key={entry.input.id} entry={entry} pending />)}
          </ol>
        </>
      )}
    </section>
  )
}

function printablePlan(days: ViewingDay[]): string {
  const lines = ['Planul zilei de vizionări — HQS Imobiliare', 'Ore Europe/Bucharest. Distanțele sunt în linie dreaptă, nu timp de deplasare.', '']
  for (const day of days) {
    lines.push(`${getWeekdayRO(day.date)}, ${formatDateRO(day.date)}`)
    for (const entry of day.confirmed) {
      const location = recordedLocation(entry.input)
      lines.push(`  ${entry.input.startTime}–${entry.input.endTime}  ${entry.input.propertyTitle}${location ? ` — ${location}` : ' — adresă neînregistrată'}`)
      if (entry.legFromPreviousKm !== null) lines.push(`      ≈ ${km(entry.legFromPreviousKm)} km în linie dreaptă de la vizionarea anterioară`)
      for (const label of flagLabels(entry)) lines.push(`      ! ${label}`)
    }
    if (day.pending.length) {
      lines.push('  În așteptare (neconfirmate):')
      for (const entry of day.pending) {
        lines.push(`  ${entry.input.startTime}–${entry.input.endTime}  ${entry.input.propertyTitle}`)
      }
    }
    lines.push('')
  }
  return lines.join('\n')
}

/**
 * Day planner over the already-loaded viewings (Phase 24). Renders nothing
 * when there is no upcoming confirmed/pending viewing to plan.
 */
export function ViewingDayPlanner({ viewings, canShareItinerary = false }: { viewings: Vizionare[]; canShareItinerary?: boolean }) {
  const plan = useMemo(
    () => buildViewingDayPlan(viewings, { fromDate: bucharestToday() }),
    [viewings],
  )
  if (!plan.days.length) return null
  const hasConfirmed = plan.days.some((day) => day.confirmed.length > 0)
  const hasPending = plan.days.some((day) => day.pending.length > 0)

  const downloadIcs = (includePending: boolean) => {
    const blob = new Blob([buildViewingIcs(plan, { includePending })], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = includePending ? 'vizionari-cu-in-asteptare.ics' : 'vizionari-confirmate.ics'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      <section aria-label="Planul zilelor de vizionare" className="mb-6 rounded-lg border p-4 print:hidden">
        <h2 className="text-base font-semibold">Planul zilelor de vizionare</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Vizionările confirmate grupate pe zile, cu pauze, suprapuneri și distanțe în linie dreaptă
          între opriri (nu timp de deplasare). Solicitările în așteptare sunt separate și marcate.
        </p>
        <div className="mt-4 space-y-5">
          {plan.days.map((day) => <DaySection key={day.date} day={day} />)}
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {hasConfirmed && (
            <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => downloadIcs(false)}>
              <CalendarArrowDown aria-hidden="true" className="size-4" />Descarcă calendar (.ics) — confirmate
            </Button>
          )}
          {hasPending && (
            <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => downloadIcs(true)}>
              <CalendarArrowDown aria-hidden="true" className="size-4" />.ics inclusiv în așteptare (tentativ)
            </Button>
          )}
          <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => window.print()}>
            <Printer aria-hidden="true" className="size-4" />Printează planul
          </Button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Fișierul .ics folosește fusul Europe/Bucharest, include adresa numai dacă este înregistrată
          (fără date de contact) și conține alarme cu o zi și cu o oră înainte — mementoul îl
          afișează aplicația ta de calendar, dacă acceptă alarmele; HQS nu trimite mementouri
          automate. Copia descărcată este statică: descarcă din nou după orice schimbare sau anulare.
        </p>
        {canShareItinerary && <ViewingItineraryShare plan={plan} />}
      </section>
      <div className="hidden print:block" aria-hidden="true">
        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{printablePlan(plan.days)}</pre>
      </div>
    </>
  )
}
