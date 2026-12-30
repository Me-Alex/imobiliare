'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  CalendarDays, Check, ChevronDown, ChevronUp, Clock, Loader2,
  SlidersHorizontal, Sparkles, User,
} from 'lucide-react'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { DAY_NAMES_SHORT } from '@/lib/constants'
import {
  addDays,
  bucharestDateOf,
  bucharestTimeZoneLabel,
  generateViewingSlots,
  isoWeekday,
  PREFERRED_DAY_PARTS,
  recommendedViewingSlots,
  VIEWING_HORIZON_DAYS,
  type PreferredDayPart,
  type ViewingSlot,
} from '@/lib/viewing-availability'
import {
  loadViewingAvailability,
  type AvailabilityLoadResult,
} from '@/lib/viewing-availability-client'
import { formatDateRO } from '@/lib/utils'

export type ViewingSelection =
  | { mode: 'slot'; slot: ViewingSlot }
  | { mode: 'request'; date: string; dayPart: PreferredDayPart }

interface StaffDatePickerStepProps {
  propertyReference: string | null
  selection: ViewingSelection | null
  onSelect: (selection: ViewingSelection) => void
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]?.toUpperCase()).join('') || 'AH'
}

/**
 * Real availability only (Phase 7 slice 7). Slots come from windows
 * agents declared in the database; when none exist (or the migration
 * is not applied yet) the step becomes a request form — a preferred
 * date and part of day an agent confirms, never a promised slot or
 * an invented person.
 */
export function StaffDatePickerStep({
  propertyReference,
  selection,
  onSelect,
}: StaffDatePickerStepProps) {
  const [loaded, setLoaded] = useState<{
    propertyReference: string | null
    result: AvailabilityLoadResult
  } | null>(null)
  const load = useMemo<AvailabilityLoadResult | { state: 'loading' }>(
    () => (loaded && loaded.propertyReference === propertyReference
      ? loaded.result
      : { state: 'loading' }),
    [loaded, propertyReference],
  )
  const [showManual, setShowManual] = useState(false)
  const [manualAgentId, setManualAgentId] = useState<string | null>(null)
  const [manualDate, setManualDate] = useState<string | null>(null)
  const [requestDate, setRequestDate] = useState<string | null>(null)
  const [requestDayPart, setRequestDayPart] = useState<PreferredDayPart | null>(null)
  const [today] = useState(() => bucharestDateOf(new Date()))

  useEffect(() => {
    let cancelled = false
    void loadViewingAvailability(propertyReference).then((result) => {
      if (!cancelled) setLoaded({ propertyReference, result })
    })
    return () => { cancelled = true }
  }, [propertyReference])

  const slots = useMemo(
    () => (load.state === 'ready'
      ? generateViewingSlots(load.payload, { now: new Date() })
      : []),
    [load],
  )
  const recommended = useMemo(() => recommendedViewingSlots(slots, 6), [slots])
  const agents = useMemo(
    () => (load.state === 'ready' ? load.payload.agents : []),
    [load],
  )
  const agentsWithSlots = useMemo(
    () => agents.filter((agent) => slots.some((slot) => slot.agentId === agent.id)),
    [agents, slots],
  )

  const calendarDays = useMemo(() => {
    const days: Array<{ date: string; dayName: string; dayNum: number }> = []
    for (let index = 1; index <= VIEWING_HORIZON_DAYS; index += 1) {
      const date = addDays(today, index)
      days.push({
        date,
        dayName: DAY_NAMES_SHORT[isoWeekday(date) - 1] ?? '',
        dayNum: Number(date.slice(8, 10)),
      })
    }
    return days
  }, [today])

  const manualSlots = useMemo(
    () => slots.filter(
      (slot) => slot.agentId === manualAgentId && slot.date === manualDate,
    ),
    [manualAgentId, manualDate, slots],
  )
  const manualDates = useMemo(
    () => new Set(
      slots.filter((slot) => slot.agentId === manualAgentId).map((slot) => slot.date),
    ),
    [manualAgentId, slots],
  )

  const chooseRequest = (date: string | null, dayPart: PreferredDayPart | null) => {
    setRequestDate(date)
    setRequestDayPart(dayPart)
    if (date && dayPart) onSelect({ mode: 'request', date, dayPart })
  }

  if (load.state === 'loading') {
    return (
      <div className="flex items-center gap-3 py-10 text-sm text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        Verificăm disponibilitatea reală a agenților…
      </div>
    )
  }

  const requestForm = (reason: string) => (
    <section aria-labelledby="viewing-request-title" className="space-y-5">
      <div>
        <h3 id="viewing-request-title" className="text-sm font-semibold">
          Trimite o cerere cu ora preferată
        </h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{reason}</p>
      </div>
      <div>
        <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />
          Ziua preferată
        </h4>
        <div className="grid grid-cols-7 gap-1">
          {calendarDays.map((day) => {
            const isSelected = requestDate === day.date
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => chooseRequest(day.date, requestDayPart)}
                aria-pressed={isSelected}
                className={`flex flex-col items-center rounded-lg px-1 py-2 text-xs transition-colors ${
                  isSelected
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'hover:bg-muted'
                }`}
              >
                <span className="font-medium">{day.dayName}</span>
                <span className="text-base font-bold leading-tight">{day.dayNum}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div>
        <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
          Partea zilei
        </h4>
        <div className="flex flex-wrap gap-2">
          {PREFERRED_DAY_PARTS.map((part) => {
            const isSelected = requestDayPart === part.value
            return (
              <button
                key={part.value}
                type="button"
                onClick={() => chooseRequest(requestDate, part.value)}
                aria-pressed={isSelected}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                  isSelected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background hover:border-primary/40 hover:bg-primary/5'
                }`}
              >
                {part.label}
              </button>
            )
          })}
        </div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          Cererea nu rezervă un interval. Orele sunt {bucharestTimeZoneLabel(today)}. Un agent o confirmă sau îți propune altă oră.
        </p>
      </div>
    </section>
  )

  if (load.state === 'migration-pending') {
    return requestForm(
      'Programarea pe intervale publicate nu este încă activată. Alege ziua și partea zilei preferate, iar echipa confirmă cererea.',
    )
  }
  if (load.state === 'error') {
    return requestForm(
      'Nu am putut încărca disponibilitatea agenților. Poți trimite o cerere cu ora preferată, iar echipa o confirmă.',
    )
  }
  if (slots.length === 0) {
    return requestForm(
      agents.length === 0
        ? 'Nu există încă agenți activi cu disponibilitate publicată. Alege ziua și partea zilei preferate, iar echipa confirmă cererea.'
        : 'Agenții nu au publicat intervale libere în următoarele două săptămâni. Alege ziua și partea zilei preferate, iar echipa confirmă cererea.',
    )
  }

  const selectedSlot = selection?.mode === 'slot' ? selection.slot : null

  return (
    <div className="space-y-6">
      <section aria-labelledby="recommended-slots-title">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 id="recommended-slots-title" className="text-sm font-semibold">
              Intervale publicate de agenți
            </h3>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
              Ore reale, declarate de fiecare agent, în fusul {bucharestTimeZoneLabel(recommended[0]?.date ?? today)}. Cererea rămâne în așteptare până când agentul o confirmă.
            </p>
          </div>
        </div>

        <div className="scroll-horizontal mt-4 flex snap-x gap-2 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 lg:grid-cols-3">
          {recommended.map((slot) => {
            const isSelected = selectedSlot?.id === slot.id
            return (
              <button
                key={slot.id}
                type="button"
                onClick={() => onSelect({ mode: 'slot', slot })}
                aria-pressed={isSelected}
                className={`min-w-[82%] snap-start rounded-xl border-2 p-3 text-left transition active:scale-[0.98] sm:min-w-0 ${
                  isSelected
                    ? 'border-primary bg-primary/5 shadow-sm'
                    : 'border-border hover:border-primary/35 hover:bg-muted/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold capitalize">{formatDateRO(slot.date)}</p>
                    <p className="mt-0.5 text-base font-bold text-primary">
                      {slot.startTime} – {slot.endTime}
                    </p>
                  </div>
                  {isSelected ? (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 truncate text-[11px] text-muted-foreground">
                  cu {slot.agentName}
                  {load.payload.preferredAgentId === slot.agentId
                    ? ' · agentul proprietății'
                    : ''}
                </p>
              </button>
            )
          })}
        </div>

        {selectedSlot ? (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-emerald-700/30 bg-emerald-700/[0.06] p-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-700 text-white">
              <Check className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold">Interval ales, de confirmat</p>
              <p className="text-xs text-muted-foreground">
                {formatDateRO(selectedSlot.date)}, {selectedSlot.startTime} ({bucharestTimeZoneLabel(selectedSlot.date)}) · {selectedSlot.agentName}
              </p>
            </div>
          </div>
        ) : null}

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-3 gap-2 text-muted-foreground"
          onClick={() => setShowManual((visible) => !visible)}
          aria-expanded={showManual}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Prefer un anumit agent sau altă zi
          {showManual
            ? <ChevronUp className="h-4 w-4" aria-hidden="true" />
            : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
        </Button>
      </section>

      {showManual ? (
        <section aria-label="Alegere manuală a agentului și datei" className="animate-rise-in space-y-6">
          <Separator />
          <div>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <User className="h-4 w-4 text-primary" aria-hidden="true" />
              Alege agentul
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {agentsWithSlots.map((agent) => {
                const isSelected = manualAgentId === agent.id
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => { setManualAgentId(agent.id); setManualDate(null) }}
                    aria-pressed={isSelected}
                    className={`rounded-xl border-2 p-4 text-left transition-colors ${
                      isSelected
                        ? 'border-primary bg-primary/5'
                        : 'border-border hover:border-primary/35 hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Avatar className="h-10 w-10">
                        <AvatarFallback className={isSelected ? 'bg-primary text-primary-foreground' : 'bg-muted'}>
                          {initials(agent.name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{agent.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {agent.role === 'ADMIN' ? 'Administrator' : 'Agent imobiliar'}
                          {load.payload.preferredAgentId === agent.id
                            ? ' · agentul proprietății'
                            : ''}
                        </p>
                      </div>
                      {isSelected ? <Check className="h-4 w-4 text-primary" aria-hidden="true" /> : null}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {manualAgentId ? (
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />
                Alege ziua
              </h3>
              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map((day) => {
                  const hasSlots = manualDates.has(day.date)
                  const isSelected = manualDate === day.date
                  return (
                    <button
                      key={day.date}
                      type="button"
                      disabled={!hasSlots}
                      onClick={() => setManualDate(day.date)}
                      aria-pressed={isSelected}
                      className={`relative flex flex-col items-center rounded-lg px-1 py-2 text-xs transition-colors ${
                        !hasSlots
                          ? 'cursor-not-allowed text-muted-foreground/35'
                          : isSelected
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'cursor-pointer hover:bg-muted'
                      }`}
                    >
                      <span className="font-medium">{day.dayName}</span>
                      <span className="text-base font-bold leading-tight">{day.dayNum}</span>
                      {hasSlots && !isSelected
                        ? <span className="absolute bottom-1 h-1 w-1 rounded-full bg-emerald-600" />
                        : null}
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}

          {manualAgentId && manualDate ? (
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                Ore publicate · {formatDateRO(manualDate)}
              </h3>
              <div className="flex flex-wrap gap-2">
                {manualSlots.map((slot) => {
                  const isSelected = selectedSlot?.id === slot.id
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => onSelect({ mode: 'slot', slot })}
                      aria-pressed={isSelected}
                      className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                        isSelected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background hover:border-primary/40 hover:bg-primary/5'
                      }`}
                    >
                      {slot.startTime} – {slot.endTime}
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}

          <Separator />
          {requestForm(
            'Nu găsești un interval potrivit? Trimite o cerere cu ziua și partea zilei preferate; un agent o confirmă sau propune altă oră.',
          )}
        </section>
      ) : null}
    </div>
  )
}
