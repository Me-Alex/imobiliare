'use client'

import { useCallback, useEffect, useState } from 'react'
import { CalendarSync, Copy, Link2, Plus, Repeat, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DAY_NAMES_FULL } from '@/lib/constants'
import {
  CALENDAR_FEED_HONESTY,
  calendarFeedPath,
  generateCalendarFeedToken,
  hashCalendarFeedToken,
} from '@/lib/calendar-feed'
import { supabase } from '@/lib/supabase'
import { formatDateRO } from '@/lib/utils'
import {
  addDays,
  bucharestTimeZoneLabel,
  bucharestDateOf,
  isAvailabilityMissingError,
  isoWeekday,
} from '@/lib/viewing-availability'

/**
 * Phase 35 panels for the staff availability page: recurring
 * exceptions and the subscribable .ics feed. Both tables arrive with
 * migration 20261230020000; before it is applied each panel says so
 * and saves nothing (no local substitute). The feed panel is
 * own-only — whoever generates a token sees the raw link, so admins
 * do not generate tokens for colleagues.
 */

interface RecurringRow {
  id: string
  weekday: number
  interval_weeks: number
  anchor_date: string
  start_date: string
  end_date: string | null
  is_off: boolean
  start_time: string | null
  end_time: string | null
  slot_minutes: number
  buffer_minutes: number
}

interface FeedTokenRow {
  id: string
  token_prefix: string
  created_at: string
  revoked_at: string | null
  last_used_at: string | null
}

type PanelState = 'loading' | 'ready' | 'migration-pending' | 'error'

function hhmm(time: string | null): string {
  return time ? time.slice(0, 5) : ''
}

/** First date on/after `date` falling on ISO `weekday`. */
function firstWeekdayOnOrAfter(date: string, weekday: number): string {
  const delta = (weekday - isoWeekday(date) + 7) % 7
  return addDays(date, delta)
}

export function RecurringExceptionsPanel({ agentId }: { agentId: string }) {
  const [state, setState] = useState<PanelState>('loading')
  const [rows, setRows] = useState<RecurringRow[]>([])
  const [saving, setSaving] = useState(false)
  const [weekday, setWeekday] = useState(5)
  const [intervalWeeks, setIntervalWeeks] = useState(1)
  const [kind, setKind] = useState<'off' | 'extra'>('off')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [startTime, setStartTime] = useState('10:00')
  const [endTime, setEndTime] = useState('14:00')
  const [slotMinutes, setSlotMinutes] = useState(60)
  const [bufferMinutes, setBufferMinutes] = useState(0)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('agent_availability_recurring_exceptions')
      .select('id,weekday,interval_weeks,anchor_date,start_date,end_date,is_off,start_time,end_time,slot_minutes,buffer_minutes')
      .eq('agent_id', agentId)
      .eq('is_active', true)
      .order('weekday')
    if (error) {
      setState(isAvailabilityMissingError(error) ? 'migration-pending' : 'error')
      return
    }
    setRows((data ?? []) as RecurringRow[])
    setState('ready')
  }, [agentId])

  useEffect(() => {
    let cancelled = false
    void supabase
      .from('agent_availability_recurring_exceptions')
      .select('id,weekday,interval_weeks,anchor_date,start_date,end_date,is_off,start_time,end_time,slot_minutes,buffer_minutes')
      .eq('agent_id', agentId)
      .eq('is_active', true)
      .order('weekday')
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setState(isAvailabilityMissingError(error) ? 'migration-pending' : 'error')
          return
        }
        setRows((data ?? []) as RecurringRow[])
        setState('ready')
      })
    return () => { cancelled = true }
  }, [agentId])

  const add = async () => {
    if (!startDate) {
      toast.error('Alege data de început.')
      return
    }
    if (endDate && endDate < startDate) {
      toast.error('Data de sfârșit trebuie să fie după data de început.')
      return
    }
    if (kind === 'extra' && startTime >= endTime) {
      toast.error('Ora de sfârșit trebuie să fie după ora de început.')
      return
    }
    setSaving(true)
    const { error } = await supabase
      .from('agent_availability_recurring_exceptions')
      .insert({
        agent_id: agentId,
        weekday,
        interval_weeks: intervalWeeks,
        anchor_date: firstWeekdayOnOrAfter(startDate, weekday),
        start_date: startDate,
        end_date: endDate || null,
        is_off: kind === 'off',
        start_time: kind === 'extra' ? startTime : null,
        end_time: kind === 'extra' ? endTime : null,
        slot_minutes: slotMinutes,
        buffer_minutes: bufferMinutes,
      })
    setSaving(false)
    if (error) {
      toast.error('Regula recurentă nu a putut fi salvată.', { description: error.message })
      return
    }
    toast.success('Regulă recurentă salvată.')
    void load()
  }

  const remove = async (id: string) => {
    const { error } = await supabase
      .from('agent_availability_recurring_exceptions')
      .delete()
      .eq('id', id)
    if (error) {
      toast.error('Regula nu a putut fi ștearsă.', { description: error.message })
      return
    }
    void load()
  }

  return (
    <div className="glass-card rounded-xl p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Repeat className="h-5 w-5 text-primary" aria-hidden="true" />
        Excepții recurente
      </h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        De exemplu „în fiecare vineri liber” sau „sâmbătă suplimentar la două
        săptămâni”, între datele alese (fără dată de sfârșit = fără termen).
        Ore {bucharestTimeZoneLabel(bucharestDateOf(new Date()))}. O excepție
        pe o dată anume are prioritate față de regula recurentă în ziua aceea.
      </p>

      {state === 'migration-pending' ? (
        <p className="mt-4 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Excepțiile recurente nu sunt încă activate (migrarea 20261230020000
          nu a fost aplicată). Nimic nu se salvează local.
        </p>
      ) : state === 'error' ? (
        <p className="mt-4 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Regulile recurente nu au putut fi încărcate.
        </p>
      ) : state === 'loading' ? (
        <p className="mt-4 text-sm text-muted-foreground">Încărcăm regulile recurente…</p>
      ) : (
        <>
          {rows.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3"
                >
                  <span className="text-sm">
                    <span className="font-medium">
                      {DAY_NAMES_FULL[row.weekday - 1]}
                      {row.interval_weeks > 1 ? `, la ${row.interval_weeks} săptămâni` : ', săptămânal'}
                    </span>{' '}
                    <span className="text-muted-foreground">
                      {row.is_off
                        ? '— zi liberă'
                        : `— suplimentar ${hhmm(row.start_time)} – ${hhmm(row.end_time)}`}
                      {`, din ${formatDateRO(row.start_date)}`}
                      {row.end_date ? ` până la ${formatDateRO(row.end_date)}` : ', fără termen'}
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void remove(row.id)}
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                    aria-label={`Șterge regula recurentă ${DAY_NAMES_FULL[row.weekday - 1]}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="recurring-weekday">Ziua</Label>
              <select
                id="recurring-weekday"
                value={weekday}
                onChange={(event) => setWeekday(Number(event.target.value))}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {DAY_NAMES_FULL.map((day, index) => (
                  <option key={day} value={index + 1}>{day}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="recurring-interval">Repetare</Label>
              <select
                id="recurring-interval"
                value={intervalWeeks}
                onChange={(event) => setIntervalWeeks(Number(event.target.value))}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value={1}>În fiecare săptămână</option>
                <option value={2}>La două săptămâni</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="recurring-kind">Tip</Label>
              <select
                id="recurring-kind"
                value={kind}
                onChange={(event) => setKind(event.target.value as 'off' | 'extra')}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="off">Zi liberă</option>
                <option value="extra">Interval suplimentar</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="recurring-start-date">Din data</Label>
              <Input
                id="recurring-start-date"
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="recurring-end-date">Până la data (opțional)</Label>
              <Input
                id="recurring-end-date"
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </div>
            {kind === 'extra' ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="recurring-start-time">De la ora</Label>
                  <Input
                    id="recurring-start-time"
                    type="time"
                    value={startTime}
                    onChange={(event) => setStartTime(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="recurring-end-time">Până la ora</Label>
                  <Input
                    id="recurring-end-time"
                    type="time"
                    value={endTime}
                    onChange={(event) => setEndTime(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="recurring-slot">Durată vizionare (min)</Label>
                  <Input
                    id="recurring-slot"
                    type="number"
                    min={15}
                    max={240}
                    step={15}
                    value={slotMinutes}
                    onChange={(event) => setSlotMinutes(Number(event.target.value))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="recurring-buffer">Pauză între vizionări (min)</Label>
                  <Input
                    id="recurring-buffer"
                    type="number"
                    min={0}
                    max={120}
                    step={5}
                    value={bufferMinutes}
                    onChange={(event) => setBufferMinutes(Number(event.target.value))}
                  />
                </div>
              </>
            ) : null}
          </div>
          <div className="mt-4 flex justify-end">
            <Button type="button" disabled={saving || !startDate} onClick={() => void add()}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Adaugă regula
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

export function CalendarFeedPanel({ agentId }: { agentId: string }) {
  const [state, setState] = useState<PanelState>('loading')
  const [rows, setRows] = useState<FeedTokenRow[]>([])
  const [saving, setSaving] = useState(false)
  // Raw link, held only in memory right after generation. The server
  // stores just its hash, so it cannot be shown again later.
  const [freshLink, setFreshLink] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('agent_calendar_feed_tokens')
      .select('id,token_prefix,created_at,revoked_at,last_used_at')
      .eq('agent_id', agentId)
      .order('created_at', { ascending: false })
    if (error) {
      setState(isAvailabilityMissingError(error) ? 'migration-pending' : 'error')
      return
    }
    setRows((data ?? []) as FeedTokenRow[])
    setState('ready')
  }, [agentId])

  useEffect(() => {
    let cancelled = false
    void supabase
      .from('agent_calendar_feed_tokens')
      .select('id,token_prefix,created_at,revoked_at,last_used_at')
      .eq('agent_id', agentId)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setState(isAvailabilityMissingError(error) ? 'migration-pending' : 'error')
          return
        }
        setRows((data ?? []) as FeedTokenRow[])
        setState('ready')
      })
    return () => { cancelled = true }
  }, [agentId])

  const generate = async () => {
    setSaving(true)
    const token = generateCalendarFeedToken()
    const { error } = await supabase.from('agent_calendar_feed_tokens').insert({
      agent_id: agentId,
      token_hash: await hashCalendarFeedToken(token),
      token_prefix: token.slice(0, 12),
    })
    setSaving(false)
    if (error) {
      toast.error('Linkul de calendar nu a putut fi generat.', { description: error.message })
      return
    }
    setFreshLink(`${window.location.origin}${calendarFeedPath(token)}`)
    toast.success('Link de calendar generat. Copiază-l acum — nu mai poate fi afișat.')
    void load()
  }

  const revoke = async (id: string) => {
    const { error } = await supabase
      .from('agent_calendar_feed_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id)
    if (error) {
      toast.error('Linkul nu a putut fi revocat.', { description: error.message })
      return
    }
    toast.success('Link revocat. Încărcările viitoare vor fi refuzate.')
    void load()
  }

  const copyFreshLink = async () => {
    if (!freshLink) return
    try {
      await navigator.clipboard.writeText(freshLink)
      toast.success('Link copiat.')
    } catch {
      toast.error('Copierea automată a eșuat. Selectează linkul manual.')
    }
  }

  return (
    <div className="glass-card rounded-xl p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <CalendarSync className="h-5 w-5 text-primary" aria-hidden="true" />
        Calendar personal (.ics)
      </h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        Abonează-ți calendarul (Google/Apple/Outlook) la vizionările tale
        înregistrate, prin link. {CALENDAR_FEED_HONESTY}
      </p>

      {state === 'migration-pending' ? (
        <p className="mt-4 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Fluxul de calendar nu este încă activat (migrarea 20261230020000 nu
          a fost aplicată). Nu se generează niciun link până atunci.
        </p>
      ) : state === 'error' ? (
        <p className="mt-4 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Linkurile de calendar nu au putut fi încărcate.
        </p>
      ) : state === 'loading' ? (
        <p className="mt-4 text-sm text-muted-foreground">Încărcăm linkurile de calendar…</p>
      ) : (
        <>
          {freshLink ? (
            <div className="mt-4 rounded-xl border border-emerald-700/30 bg-emerald-700/[0.06] p-4">
              <p className="text-sm font-semibold">Link nou — afișat o singură dată</p>
              <p className="mt-1 break-all font-mono text-xs">{freshLink}</p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                Pe server se păstrează doar amprenta (hash) a linkului, deci nu
                mai poate fi recuperat. Dacă îl pierzi, generează altul și
                revocă-l pe acesta.
              </p>
              <Button type="button" size="sm" className="mt-3" onClick={() => void copyFreshLink()}>
                <Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Copiază linkul
              </Button>
            </div>
          ) : null}

          {rows.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3"
                >
                  <span className="text-sm">
                    <span className="font-mono text-xs">{row.token_prefix}…</span>{' '}
                    <span className="text-muted-foreground">
                      creat {formatDateRO(row.created_at.slice(0, 10))}
                      {row.revoked_at
                        ? ` · revocat ${formatDateRO(row.revoked_at.slice(0, 10))}`
                        : row.last_used_at
                          ? ` · încărcat ultima dată ${formatDateRO(row.last_used_at.slice(0, 10))}`
                          : ' · niciodată încărcat încă'}
                    </span>
                  </span>
                  {!row.revoked_at ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void revoke(row.id)}
                    >
                      Revocă
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              Niciun link de calendar generat încă.
            </p>
          )}

          <div className="mt-4 flex justify-end">
            <Button type="button" disabled={saving} onClick={() => void generate()}>
              <Link2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Generează link de calendar
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
