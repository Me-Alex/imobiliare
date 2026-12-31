'use client'

import { useMemo, useState } from 'react'
import { BellRing, CalendarArrowDown, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDateRO } from '@/lib/utils'
import type { Vizionare } from '@/lib/types'
import {
  buildViewingReminderIcs,
  buildViewingReminders,
  VIEWING_REMINDER_BUCKET_LABELS,
  VIEWING_REMINDERS_HONESTY,
  viewingReminderWhenLabel,
  type ViewingReminder,
} from '@/lib/viewing-reminders'

function computedAtLabel(now: Date): string {
  return new Intl.DateTimeFormat('ro-RO', {
    timeZone: 'Europe/Bucharest',
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23',
  }).format(now)
}

function ReminderLine({ reminder }: { reminder: ViewingReminder }) {
  const { input } = reminder
  const pending = reminder.status === 'pending'
  return (
    <li className="border-l-2 border-border pl-3">
      <p className="text-sm">
        <span className="font-medium">{viewingReminderWhenLabel(reminder)}</span>
        {' · '}
        <span className="tabular-nums">{formatDateRO(input.date)}, {input.startTime}–{input.endTime}</span>
        {' · '}{input.propertyTitle}
        {pending && <span className="text-muted-foreground"> · în așteptare, neconfirmată</span>}
        {reminder.status === 'checked_in' && <span className="text-muted-foreground"> · în desfășurare</span>}
      </p>
      <p className="text-xs text-muted-foreground">
        {VIEWING_REMINDER_BUCKET_LABELS[reminder.bucket]}
        {' · '}{reminder.location ?? 'Adresă neînregistrată'}
        {input.staffName ? ` · Agent: ${input.staffName}` : ''}
        {' · ore Europe/Bucharest'}
      </p>
    </li>
  )
}

/**
 * On-open viewing reminders (Phase 64). Computed from the already
 * loaded viewings when the page opens (and on recalculate) — there is
 * no scheduler behind this panel and the copy says so. Renders nothing
 * when no confirmed/pending viewing falls inside the horizon.
 */
export function ViewingReminders({ viewings }: { viewings: Vizionare[] }) {
  const [now, setNow] = useState(() => new Date())
  const result = useMemo(() => buildViewingReminders(viewings, { now }), [viewings, now])
  if (!result.reminders.length) return null

  const hasConfirmed = result.reminders.some((reminder) => reminder.status !== 'pending')
  const hasPending = result.reminders.some((reminder) => reminder.status === 'pending')
  const { excluded } = result
  const excludedNotes: string[] = []
  if (excluded.cancelled > 0) {
    excludedNotes.push(`${excluded.cancelled} vizionări anulate nu apar în listă`)
  }
  if (excluded.past > 0) excludedNotes.push(`${excluded.past} deja încheiate`)
  if (excluded.invalid > 0) excludedNotes.push(`${excluded.invalid} cu interval înregistrat invalid`)
  if (excluded.beyondHorizon > 0) {
    excludedNotes.push(`${excluded.beyondHorizon} după următoarele ${result.horizonDays} zile (în planul de mai jos)`)
  }

  const downloadIcs = (includePending: boolean) => {
    const { ics } = buildViewingReminderIcs(result, { includePending })
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = includePending
      ? 'mementouri-vizionari-cu-in-asteptare.ics'
      : 'mementouri-vizionari-confirmate.ics'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section aria-label="Mementouri vizionări" className="mb-6 rounded-lg border p-4 print:hidden">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <BellRing aria-hidden="true" className="size-4" />
          Mementouri — următoarele {result.horizonDays} zile
        </h2>
        <Button
          type="button" variant="outline" className="min-h-11 gap-2"
          onClick={() => setNow(new Date())}
        >
          <RefreshCw aria-hidden="true" className="size-4" />Recalculează acum
        </Button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Calculat la deschiderea paginii ({computedAtLabel(now)}, Europe/Bucharest) din
        vizionările înregistrate. {VIEWING_REMINDERS_HONESTY}
      </p>
      <ol className="mt-4 space-y-3">
        {result.reminders.map((reminder) => (
          <ReminderLine key={reminder.input.id} reminder={reminder} />
        ))}
      </ol>
      {excludedNotes.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          Nu sunt incluse: {excludedNotes.join('; ')}.
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {hasConfirmed && (
          <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => downloadIcs(false)}>
            <CalendarArrowDown aria-hidden="true" className="size-4" />
            Descarcă mementouri .ics — confirmate
          </Button>
        )}
        {hasPending && (
          <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => downloadIcs(true)}>
            <CalendarArrowDown aria-hidden="true" className="size-4" />
            .ics inclusiv în așteptare (tentativ)
          </Button>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Fișierul .ics conține alarme cu o zi și cu o oră înainte, pe fusul
        Europe/Bucharest, și adresa numai dacă este înregistrată; fără date de
        contact. Este o copie statică: dacă o vizionare se schimbă sau se
        anulează, descarcă-l din nou.
      </p>
    </section>
  )
}
