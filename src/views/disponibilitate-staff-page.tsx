'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CalendarDays, CalendarOff, Clock, Loader2, Plus, Trash2, Users,
} from 'lucide-react'
import { toast } from 'sonner'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageHero } from '@/components/layout/page-hero'
import { PageState } from '@/components/ui/page-state'
import { useAuth } from '@/contexts/auth-context'
import { DAY_NAMES_FULL } from '@/lib/constants'
import { supabase } from '@/lib/supabase'
import {
  bucharestDateOf,
  bucharestTimeZoneLabel,
  isAvailabilityMissingError,
} from '@/lib/viewing-availability'
import {
  CalendarFeedPanel,
  RecurringExceptionsPanel,
} from '@/components/staff/availability-depth-panels'
import { cn, formatDateRO } from '@/lib/utils'

interface AgentOption {
  id: string
  name: string
  role: string
}

interface WindowRow {
  id: string
  agent_id: string
  weekday: number
  start_time: string
  end_time: string
  slot_minutes: number
  buffer_minutes: number
  is_active: boolean
}

interface ExceptionRow {
  id: string
  agent_id: string
  exception_date: string
  is_off: boolean
  start_time: string | null
  end_time: string | null
  slot_minutes: number
  buffer_minutes: number
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]?.toUpperCase()).join('') || 'AH'
}

function hhmm(time: string): string {
  return time.slice(0, 5)
}

/**
 * Agent availability editor (Phase 7 slice 7).
 *
 * Weekly windows + date exceptions in Supabase
 * (agent_availability_windows / _exceptions, migration
 * 20261229030000). Agents edit their own; admins edit anyone's.
 * Before the migration is applied this page says so and saves
 * nothing — the old localStorage slots never reached clients.
 */
export function DisponibilitateStaffPage() {
  const { profile } = useAuth()
  const [adminAgents, setAdminAgents] = useState<AgentOption[]>([])
  const [pickedAgentId, setSelectedAgentId] = useState<string | null>(null)
  const [windows, setWindows] = useState<WindowRow[]>([])
  const [exceptions, setExceptions] = useState<ExceptionRow[]>([])
  const [loadState, setLoadState] = useState<'ready' | 'migration-pending' | 'error' | null>(null)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [saving, setSaving] = useState(false)

  const [weekday, setWeekday] = useState(1)
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('17:00')
  const [slotMinutes, setSlotMinutes] = useState(60)
  const [bufferMinutes, setBufferMinutes] = useState(0)

  const [exceptionDate, setExceptionDate] = useState('')
  const [exceptionKind, setExceptionKind] = useState<'off' | 'extra'>('off')
  const [exceptionStart, setExceptionStart] = useState('10:00')
  const [exceptionEnd, setExceptionEnd] = useState('14:00')

  const isAdmin = profile?.role === 'ADMIN'
  const isAgent = profile?.role === 'AGENT'

  const agents = useMemo<AgentOption[]>(() => {
    if (isAgent && profile) {
      return [{ id: profile.id, name: profile.fullName, role: profile.role }]
    }
    return adminAgents
  }, [adminAgents, isAgent, profile])
  const selectedAgentId = pickedAgentId ?? agents[0]?.id ?? null
  const state = loadState && loadedFor === selectedAgentId ? loadState : 'loading'

  useEffect(() => {
    if (!profile || !isAdmin) return
    let cancelled = false
    void supabase
      .from('profiles')
      .select('id,full_name,name,role')
      .in('role', ['AGENT', 'ADMIN'])
      .eq('is_active', true)
      .order('full_name')
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setLoadState('error')
          setErrorMessage(error.message)
          return
        }
        const rows = (data ?? []).map((row) => ({
          id: row.id as string,
          name: (row.full_name as string) || (row.name as string) || 'Agent HQS',
          role: row.role as string,
        }))
        setAdminAgents(rows)
      })
    return () => { cancelled = true }
  }, [isAdmin, isAgent, profile])

  const fetchAvailability = useCallback(async (agentId: string) => {
    const [windowsResult, exceptionsResult] = await Promise.all([
      supabase
        .from('agent_availability_windows')
        .select('id,agent_id,weekday,start_time,end_time,slot_minutes,buffer_minutes,is_active')
        .eq('agent_id', agentId)
        .order('weekday')
        .order('start_time'),
      supabase
        .from('agent_availability_exceptions')
        .select('id,agent_id,exception_date,is_off,start_time,end_time,slot_minutes,buffer_minutes')
        .eq('agent_id', agentId)
        .gte('exception_date', new Date().toISOString().slice(0, 10))
        .order('exception_date'),
    ])
    return { windowsResult, exceptionsResult }
  }, [])

  const applyAvailability = useCallback((
    agentId: string,
    result: Awaited<ReturnType<typeof fetchAvailability>>,
  ) => {
    const error = result.windowsResult.error ?? result.exceptionsResult.error
    if (error) {
      setLoadState(isAvailabilityMissingError(error) ? 'migration-pending' : 'error')
      setErrorMessage(error.message)
      setLoadedFor(agentId)
      return
    }
    setWindows((result.windowsResult.data ?? []) as WindowRow[])
    setExceptions((result.exceptionsResult.data ?? []) as ExceptionRow[])
    setLoadState('ready')
    setLoadedFor(agentId)
  }, [])

  const load = useCallback(async (agentId: string) => {
    applyAvailability(agentId, await fetchAvailability(agentId))
  }, [applyAvailability, fetchAvailability])

  useEffect(() => {
    if (!selectedAgentId) return
    let cancelled = false
    void fetchAvailability(selectedAgentId).then((result) => {
      if (!cancelled) applyAvailability(selectedAgentId, result)
    })
    return () => { cancelled = true }
  }, [applyAvailability, fetchAvailability, selectedAgentId])

  const selectedAgent = useMemo(
    () => agents.find((agent) => agent.id === selectedAgentId) ?? null,
    [agents, selectedAgentId],
  )

  const addWindow = async () => {
    if (!selectedAgentId) return
    if (startTime >= endTime) {
      toast.error('Ora de sfârșit trebuie să fie după ora de început.')
      return
    }
    setSaving(true)
    const { error } = await supabase.from('agent_availability_windows').insert({
      agent_id: selectedAgentId,
      weekday,
      start_time: startTime,
      end_time: endTime,
      slot_minutes: slotMinutes,
      buffer_minutes: bufferMinutes,
    })
    setSaving(false)
    if (error) {
      toast.error('Intervalul nu a putut fi salvat.', { description: error.message })
      return
    }
    toast.success('Interval săptămânal salvat.')
    void load(selectedAgentId)
  }

  const addWeekdays = async () => {
    if (!selectedAgentId) return
    if (startTime >= endTime) {
      toast.error('Ora de sfârșit trebuie să fie după ora de început.')
      return
    }
    setSaving(true)
    const { error } = await supabase.from('agent_availability_windows').upsert(
      [1, 2, 3, 4, 5].map((day) => ({
        agent_id: selectedAgentId,
        weekday: day,
        start_time: startTime,
        end_time: endTime,
        slot_minutes: slotMinutes,
        buffer_minutes: bufferMinutes,
      })),
      { onConflict: 'agent_id,weekday,start_time,end_time', ignoreDuplicates: true },
    )
    setSaving(false)
    if (error) {
      toast.error('Intervalele nu au putut fi salvate.', { description: error.message })
      return
    }
    toast.success('Program Luni–Vineri salvat.')
    void load(selectedAgentId)
  }

  const deleteWindow = async (id: string) => {
    if (!selectedAgentId) return
    const { error } = await supabase
      .from('agent_availability_windows')
      .delete()
      .eq('id', id)
    if (error) {
      toast.error('Intervalul nu a putut fi șters.', { description: error.message })
      return
    }
    void load(selectedAgentId)
  }

  const addException = async () => {
    if (!selectedAgentId || !exceptionDate) {
      toast.error('Alege o dată.')
      return
    }
    if (exceptionKind === 'extra' && exceptionStart >= exceptionEnd) {
      toast.error('Ora de sfârșit trebuie să fie după ora de început.')
      return
    }
    setSaving(true)
    const { error } = await supabase.from('agent_availability_exceptions').insert({
      agent_id: selectedAgentId,
      exception_date: exceptionDate,
      is_off: exceptionKind === 'off',
      start_time: exceptionKind === 'extra' ? exceptionStart : null,
      end_time: exceptionKind === 'extra' ? exceptionEnd : null,
      slot_minutes: slotMinutes,
      buffer_minutes: bufferMinutes,
    })
    setSaving(false)
    if (error) {
      toast.error('Excepția nu a putut fi salvată.', { description: error.message })
      return
    }
    toast.success(exceptionKind === 'off' ? 'Zi liberă salvată.' : 'Interval suplimentar salvat.')
    setExceptionDate('')
    void load(selectedAgentId)
  }

  const deleteException = async (id: string) => {
    if (!selectedAgentId) return
    const { error } = await supabase
      .from('agent_availability_exceptions')
      .delete()
      .eq('id', id)
    if (error) {
      toast.error('Excepția nu a putut fi ștearsă.', { description: error.message })
      return
    }
    void load(selectedAgentId)
  }

  if (profile && !isAgent && !isAdmin) {
    return (
      <>
        <PageHero
          icon={CalendarDays}
          title="Disponibilitatea echipei"
          description="Doar agenții și administratorii își publică disponibilitatea."
        />
        <section className="py-6">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <PageState
              tone="neutral"
              title="Acces restricționat"
              description="Contul tău nu are rol de agent sau administrator."
            />
          </div>
        </section>
      </>
    )
  }

  return (
    <>
      <PageHero
        icon={CalendarDays}
        title="Disponibilitatea echipei"
        description={isAgent
          ? 'Publică intervalele în care poți face vizionări. Clienții văd doar orele declarate aici.'
          : 'Alege un coleg și gestionează intervalele publicate pentru vizionări.'}
        breadcrumb={[{ label: 'Acasa', page: 'acasa' }, { label: 'Disponibilitatea echipei' }]}
      />

      <section className="py-6">
        <div className="mx-auto max-w-4xl space-y-8 px-4 sm:px-6 lg:px-8">
          {isAdmin ? (
            <div>
              <Label className="mb-3 block text-sm font-medium text-muted-foreground">
                <Users className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                Alege un coleg
              </Label>
              {agents.length === 0 && state !== 'loading' ? (
                <p className="text-sm text-muted-foreground">
                  Nu există agenți activi în baza de date.
                </p>
              ) : (
                <div className="flex gap-3 overflow-x-auto pb-2">
                  {agents.map((agent) => (
                    <button
                      key={agent.id}
                      type="button"
                      onClick={() => setSelectedAgentId(agent.id)}
                      aria-pressed={selectedAgentId === agent.id}
                      className={cn(
                        'flex shrink-0 items-center gap-3 rounded-xl border-2 px-4 py-3 transition-colors',
                        selectedAgentId === agent.id
                          ? 'border-primary bg-primary/5'
                          : 'border-border bg-card hover:border-primary/40',
                      )}
                    >
                      <Avatar className="h-10 w-10">
                        <AvatarFallback className={cn(
                          'text-sm font-semibold',
                          selectedAgentId === agent.id
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground',
                        )}>
                          {initials(agent.name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-left">
                        <span className="block text-sm font-medium leading-tight">{agent.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {agent.role === 'ADMIN' ? 'Administrator' : 'Agent imobiliar'}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {state === 'migration-pending' ? (
            <PageState
              tone="neutral"
              icon={CalendarOff}
              title="Disponibilitatea nu este încă activată"
              description="Migrarea bazei de date pentru disponibilitate (20261229030000) nu a fost aplicată. Până atunci clienții trimit cereri cu ora preferată, iar nimic nu se salvează local."
            />
          ) : state === 'error' ? (
            <PageState
              tone="error"
              title="Disponibilitatea nu a putut fi încărcată"
              description={errorMessage}
              action={selectedAgentId
                ? <Button onClick={() => void load(selectedAgentId)}>Reîncearcă</Button>
                : undefined}
            />
          ) : state === 'loading' || !selectedAgent ? (
            <div className="flex items-center gap-3 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              Încărcăm disponibilitatea…
            </div>
          ) : (
            <>
              <div className="glass-card rounded-xl p-6">
                <h2 className="text-lg font-semibold">
                  Program săptămânal — {selectedAgent.name}
                </h2>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Intervalele se repetă săptămânal, ora {bucharestTimeZoneLabel(bucharestDateOf(new Date()))}. Clienții pot cere
                  o vizionare în aceste ore; cererea rămâne în așteptare până la confirmare.
                </p>

                {windows.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                    Niciun interval publicat. Clienții pot trimite doar cereri cu ora preferată.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2">
                    {windows.map((window) => (
                      <li
                        key={window.id}
                        className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3"
                      >
                        <span className="flex items-center gap-3 text-sm">
                          <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                          <span className="font-medium">
                            {DAY_NAMES_FULL[window.weekday - 1]}
                          </span>
                          <span className="font-mono">
                            {hhmm(window.start_time)} – {hhmm(window.end_time)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            vizionări de {window.slot_minutes} min
                            {window.buffer_minutes > 0
                              ? `, pauză ${window.buffer_minutes} min`
                              : ''}
                          </span>
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void deleteWindow(window.id)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                          aria-label={`Șterge intervalul ${DAY_NAMES_FULL[window.weekday - 1]} ${hhmm(window.start_time)}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <div className="space-y-2">
                    <Label htmlFor="window-weekday">Ziua</Label>
                    <select
                      id="window-weekday"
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
                    <Label htmlFor="window-start">De la ora</Label>
                    <Input
                      id="window-start"
                      type="time"
                      value={startTime}
                      onChange={(event) => setStartTime(event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="window-end">Până la ora</Label>
                    <Input
                      id="window-end"
                      type="time"
                      value={endTime}
                      onChange={(event) => setEndTime(event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="window-slot">Durată vizionare (min)</Label>
                    <Input
                      id="window-slot"
                      type="number"
                      min={15}
                      max={240}
                      step={15}
                      value={slotMinutes}
                      onChange={(event) => setSlotMinutes(Number(event.target.value))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="window-buffer">Pauză între vizionări (min)</Label>
                    <Input
                      id="window-buffer"
                      type="number"
                      min={0}
                      max={120}
                      step={5}
                      value={bufferMinutes}
                      onChange={(event) => setBufferMinutes(Number(event.target.value))}
                    />
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" disabled={saving} onClick={() => void addWeekdays()}>
                    Aplică Luni–Vineri
                  </Button>
                  <Button type="button" disabled={saving} onClick={() => void addWindow()}>
                    <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    Adaugă intervalul
                  </Button>
                </div>
              </div>

              <div className="glass-card rounded-xl p-6">
                <h2 className="text-lg font-semibold">Excepții pe date</h2>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Zile libere sau intervale suplimentare, peste programul săptămânal.
                </p>
                {exceptions.length > 0 ? (
                  <ul className="mt-4 space-y-2">
                    {exceptions.map((exception) => (
                      <li
                        key={exception.id}
                        className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3"
                      >
                        <span className="text-sm">
                          <span className="font-medium capitalize">
                            {formatDateRO(exception.exception_date)}
                          </span>{' '}
                          <span className="text-muted-foreground">
                            {exception.is_off
                              ? '— zi liberă'
                              : `— suplimentar ${hhmm(exception.start_time ?? '')} – ${hhmm(exception.end_time ?? '')}`}
                          </span>
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void deleteException(exception.id)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                          aria-label={`Șterge excepția din ${exception.exception_date}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div className="space-y-2">
                    <Label htmlFor="exception-date">Data</Label>
                    <Input
                      id="exception-date"
                      type="date"
                      value={exceptionDate}
                      onChange={(event) => setExceptionDate(event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="exception-kind">Tip</Label>
                    <select
                      id="exception-kind"
                      value={exceptionKind}
                      onChange={(event) => setExceptionKind(event.target.value as 'off' | 'extra')}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="off">Zi liberă</option>
                      <option value="extra">Interval suplimentar</option>
                    </select>
                  </div>
                  {exceptionKind === 'extra' ? (
                    <>
                      <div className="space-y-2">
                        <Label htmlFor="exception-start">De la ora</Label>
                        <Input
                          id="exception-start"
                          type="time"
                          value={exceptionStart}
                          onChange={(event) => setExceptionStart(event.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="exception-end">Până la ora</Label>
                        <Input
                          id="exception-end"
                          type="time"
                          value={exceptionEnd}
                          onChange={(event) => setExceptionEnd(event.target.value)}
                        />
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="mt-4 flex justify-end">
                  <Button type="button" disabled={saving || !exceptionDate} onClick={() => void addException()}>
                    <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    Adaugă excepția
                  </Button>
                </div>
              </div>

              <RecurringExceptionsPanel
                key={`recurring-${selectedAgent.id}`}
                agentId={selectedAgent.id}
              />
              {profile && selectedAgent.id === profile.id ? (
                <CalendarFeedPanel
                  key={`feed-${selectedAgent.id}`}
                  agentId={selectedAgent.id}
                />
              ) : (
                <p className="text-xs leading-5 text-muted-foreground">
                  Linkul de calendar (.ics) este personal: fiecare agent și-l
                  generează și și-l revocă singur, din pagina lui de
                  disponibilitate.
                </p>
              )}
            </>
          )}
        </div>
      </section>
    </>
  )
}
